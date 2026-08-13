#!/usr/bin/env node
/**
 * Seeds the Purelane development store from catalog.json.
 *
 * Creates, idempotently:
 *   - the four metafield definitions the sections read
 *   - the bestsellers and bundles collections
 *   - twelve products with images, inventory and metafield values,
 *     including the sold-out, no-image and long-title edge cases
 *
 * Re-running updates in place rather than duplicating, so it is safe to run
 * after editing catalog.json.
 *
 * Usage:
 *   export SHOPIFY_STORE=your-store.myshopify.com
 *   export SHOPIFY_ADMIN_TOKEN=shpat_...
 *   node seed/seed.mjs
 *
 * The token comes from Settings > Apps and sales channels > Develop apps >
 * Create an app > Admin API access scopes. Scopes needed:
 *   write_products, read_products, write_inventory, read_inventory,
 *   write_publications
 *
 * No dependencies — Node 18+ for native fetch and FormData.
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2026-01';
const STORE = process.env.SHOPIFY_STORE;
const TOKEN = process.env.SHOPIFY_ADMIN_TOKEN;

if (!STORE || !TOKEN) {
  console.error('Set SHOPIFY_STORE and SHOPIFY_ADMIN_TOKEN first. See the header of this file.');
  process.exit(1);
}

const ENDPOINT = `https://${STORE}/admin/api/${API_VERSION}/graphql.json`;

/* ------------------------------------------------------------------ */
/* GraphQL plumbing                                                     */
/* ------------------------------------------------------------------ */

let callCount = 0;

async function gql(query, variables = {}) {
  callCount += 1;

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': TOKEN,
      },
      body: JSON.stringify({ query, variables }),
    });

    // Admin API throttles at a leaky-bucket rate; back off rather than fail.
    if (res.status === 429 || res.status >= 500) {
      const wait = 500 * 2 ** (attempt - 1);
      console.warn(`  … ${res.status}, retrying in ${wait}ms`);
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }

    const body = await res.json();

    if (body.errors) {
      throw new Error(`GraphQL: ${JSON.stringify(body.errors, null, 2)}`);
    }

    // Every Shopify mutation returns its own userErrors array; a 200 does not
    // mean the write succeeded.
    for (const [key, value] of Object.entries(body.data ?? {})) {
      const errs = value?.userErrors ?? value?.mediaUserErrors;
      if (errs?.length) {
        throw new Error(`${key}: ${errs.map((e) => `${e.field ?? ''} ${e.message}`).join('; ')}`);
      }
    }

    return body.data;
  }

  throw new Error('Gave up after 5 attempts');
}

/* ------------------------------------------------------------------ */
/* Metafield definitions                                                */
/* ------------------------------------------------------------------ */

const DEFINITIONS = [
  {
    name: 'Card badge',
    namespace: 'custom',
    key: 'badge',
    type: 'single_line_text_field',
    description: 'Short pill shown on the product card, e.g. Best seller, New, Top rated. Leave blank for none.',
    ownerType: 'PRODUCT',
  },
  {
    name: 'Benefit line',
    namespace: 'custom',
    key: 'benefit',
    type: 'single_line_text_field',
    description: 'One-line benefit shown under the product in bundle and combo layouts.',
    ownerType: 'PRODUCT',
  },
  // On ratings, and why there are two namespaces:
  //
  // `reviews.rating` / `reviews.rating_count` are the keys Shopify's own
  // Product Reviews app and the major third-party apps write to, so the card
  // reads them first. But `reviews` is a *reserved* namespace:
  // metafieldDefinitionCreate refuses it ("reserved for standard
  // definitions"), and no standard template is offered for it until such an
  // app is installed — verified by paginating all 5,000 templates on this
  // store, where the reviews namespace does not appear at all.
  //
  // Values written to a namespace with no definition are still readable in
  // Liquid, so the storefront renders correctly — but there is no admin UI,
  // so a merchant cannot edit them. That fails the merchant-editable bar.
  //
  // So `custom.rating` / `custom.rating_count` are defined as the editable
  // fallback, and the card reads reviews.* first, custom.* second. A real
  // review app wins automatically when one exists; the merchant stays in
  // control when one does not.
  {
    name: 'Rating',
    namespace: 'custom',
    key: 'rating',
    type: 'rating',
    description: 'Average review score shown on product cards. A review app writing to reviews.rating overrides this.',
    ownerType: 'PRODUCT',
    validations: [
      { name: 'scale_min', value: '1.0' },
      { name: 'scale_max', value: '5.0' },
    ],
  },
  {
    name: 'Rating count',
    namespace: 'custom',
    key: 'rating_count',
    type: 'number_integer',
    description: 'Number of reviews behind the average.',
    ownerType: 'PRODUCT',
  },
];

async function enableStandardDefinition(def) {
  const templates = await gql(
    `query {
      standardMetafieldDefinitionTemplates(first: 250) {
        nodes { id name namespace key ownerTypes }
      }
    }`
  );

  const template = templates.standardMetafieldDefinitionTemplates.nodes.find(
    (t) => t.namespace === def.namespace && t.key === def.key && t.ownerTypes.includes(def.ownerType)
  );

  if (!template) {
    console.log(`  ! ${def.namespace}.${def.key} — no standard template found, skipping`);
    return;
  }

  await gql(
    `mutation($id: ID!, $ownerType: MetafieldOwnerType!) {
      standardMetafieldDefinitionEnable(id: $id, ownerType: $ownerType) {
        createdDefinition { id }
        userErrors { field message }
      }
    }`,
    { id: template.id, ownerType: def.ownerType }
  );

  console.log(`  + ${def.namespace}.${def.key} (standard definition enabled)`);
}

async function ensureDefinitions() {
  console.log('\nMetafield definitions');

  for (const def of DEFINITIONS) {
    const existing = await gql(
      `query($ns: String!, $key: String!) {
        metafieldDefinitions(first: 1, ownerType: PRODUCT, namespace: $ns, key: $key) {
          nodes { id }
        }
      }`,
      { ns: def.namespace, key: def.key }
    );

    if (existing.metafieldDefinitions.nodes.length) {
      console.log(`  = ${def.namespace}.${def.key} (already defined)`);
      continue;
    }

    if (def.standard) {
      await enableStandardDefinition(def);
      continue;
    }

    await gql(
      `mutation($definition: MetafieldDefinitionInput!) {
        metafieldDefinitionCreate(definition: $definition) {
          createdDefinition { id }
          userErrors { field message }
        }
      }`,
      { definition: def }
    );

    console.log(`  + ${def.namespace}.${def.key}`);
  }
}

/* ------------------------------------------------------------------ */
/* Sales channel publication                                            */
/*                                                                      */
/* productCreate does NOT publish to the Online Store. Everything is     */
/* created correctly, the Admin API reports it correctly, and the        */
/* storefront renders nothing at all — collections come back empty and   */
/* product settings resolve to blank. Publishing is a separate call.     */
/* ------------------------------------------------------------------ */

let onlineStorePublicationId = null;

async function getOnlineStorePublicationId() {
  if (onlineStorePublicationId) return onlineStorePublicationId;

  const res = await gql(`query { publications(first: 25) { nodes { id name } } }`);
  const pub =
    res.publications.nodes.find((p) => p.name === 'Online Store') ?? res.publications.nodes[0];

  if (!pub) throw new Error('No sales channel publication found — is the Online Store channel installed?');

  onlineStorePublicationId = pub.id;
  return pub.id;
}

async function publish(id) {
  const publicationId = await getOnlineStorePublicationId();
  await gql(
    `mutation($id: ID!, $input: [PublicationInput!]!) {
      publishablePublish(id: $id, input: $input) {
        userErrors { field message }
      }
    }`,
    { id, input: [{ publicationId }] }
  );
}

/* ------------------------------------------------------------------ */
/* Collections                                                          */
/* ------------------------------------------------------------------ */

async function ensureCollection(col) {
  const found = await gql(
    `query($q: String!) { collections(first: 1, query: $q) { nodes { id handle } } }`,
    { q: `handle:${col.handle}` }
  );

  if (found.collections.nodes.length) {
    await publish(found.collections.nodes[0].id);
    console.log(`  = ${col.handle}`);
    return found.collections.nodes[0].id;
  }

  const created = await gql(
    `mutation($input: CollectionInput!) {
      collectionCreate(input: $input) {
        collection { id }
        userErrors { field message }
      }
    }`,
    { input: { handle: col.handle, title: col.title, descriptionHtml: col.description } }
  );

  await publish(created.collectionCreate.collection.id);
  console.log(`  + ${col.handle}`);
  return created.collectionCreate.collection.id;
}

/* ------------------------------------------------------------------ */
/* Images — staged upload, then attach as product media                 */
/* ------------------------------------------------------------------ */

async function uploadImage(filename) {
  const bytes = await readFile(join(HERE, 'png', filename));

  const staged = await gql(
    `mutation($input: [StagedUploadInput!]!) {
      stagedUploadsCreate(input: $input) {
        stagedTargets { url resourceUrl parameters { name value } }
        userErrors { field message }
      }
    }`,
    {
      input: [
        {
          filename,
          mimeType: 'image/png',
          resource: 'IMAGE',
          httpMethod: 'POST',
        },
      ],
    }
  );

  const target = staged.stagedUploadsCreate.stagedTargets[0];
  const form = new FormData();
  for (const { name, value } of target.parameters) form.append(name, value);
  form.append('file', new Blob([bytes], { type: 'image/png' }), filename);

  const upload = await fetch(target.url, { method: 'POST', body: form });
  if (!upload.ok) {
    throw new Error(`Upload of ${filename} failed: ${upload.status} ${await upload.text()}`);
  }

  return target.resourceUrl;
}

/* ------------------------------------------------------------------ */
/* Products                                                             */
/* ------------------------------------------------------------------ */

function metafieldsFor(product) {
  const m = product.metafields ?? {};
  const out = [];

  if (m.badge) out.push({ namespace: 'custom', key: 'badge', type: 'single_line_text_field', value: m.badge });
  if (m.benefit) out.push({ namespace: 'custom', key: 'benefit', type: 'single_line_text_field', value: m.benefit });

  // Seeded into `custom`, which has a definition and is therefore editable in
  // the admin. `reviews.*` is left for a real review app to own.
  if (m.rating != null) {
    out.push({
      namespace: 'custom',
      key: 'rating',
      type: 'rating',
      value: JSON.stringify({ value: String(m.rating), scale_min: '1.0', scale_max: '5.0' }),
    });
  }

  if (m.ratingCount != null) {
    out.push({ namespace: 'custom', key: 'rating_count', type: 'number_integer', value: String(m.ratingCount) });
  }

  return out;
}

async function findProduct(handle) {
  const res = await gql(
    `query($q: String!) {
      products(first: 1, query: $q) {
        nodes { id variants(first: 1) { nodes { id inventoryItem { id } } } }
      }
    }`,
    { q: `handle:${handle}` }
  );
  return res.products.nodes[0] ?? null;
}

async function seedProduct(product, collectionIds) {
  const existing = await findProduct(product.handle);
  const label = product.edgeCase ? `${product.handle}  [${product.edgeCase}]` : product.handle;

  const input = {
    handle: product.handle,
    title: product.title,
    descriptionHtml: `<p>${product.description}</p>`,
    productType: product.productType,
    tags: product.tags,
    vendor: 'Purelane',
    status: 'ACTIVE',
    metafields: metafieldsFor(product),
    collectionsToJoin: (product.collections ?? []).map((h) => collectionIds[h]).filter(Boolean),
  };

  let productId;

  if (existing) {
    productId = existing.id;
    const data = await gql(
      `mutation($input: ProductInput!) {
        productUpdate(input: $input) { product { id } userErrors { field message } }
      }`,
      { input: { ...input, id: productId } }
    );
    void data;
    console.log(`  = ${label}`);
  } else {
    const data = await gql(
      `mutation($input: ProductInput!) {
        productCreate(input: $input) { product { id } userErrors { field message } }
      }`,
      { input }
    );
    productId = data.productCreate.product.id;
    console.log(`  + ${label}`);
  }

  await publish(productId);

  /* ---- image ---------------------------------------------------- */

  if (product.image) {
    const media = await gql(
      `query($id: ID!) { product(id: $id) { media(first: 1) { nodes { id } } } }`,
      { id: productId }
    );

    if (!media.product.media.nodes.length) {
      const resourceUrl = await uploadImage(product.image);
      await gql(
        `mutation($productId: ID!, $media: [CreateMediaInput!]!) {
          productCreateMedia(productId: $productId, media: $media) {
            mediaUserErrors { field message }
          }
        }`,
        {
          productId,
          media: [
            {
              originalSource: resourceUrl,
              alt: product.imageAlt ?? product.title,
              mediaContentType: 'IMAGE',
            },
          ],
        }
      );
      console.log(`      image: ${product.image}`);
    }
  }

  /* ---- variant: price, compare-at, inventory --------------------- */

  const fresh = await findProduct(product.handle);
  const variant = fresh.variants.nodes[0];

  await gql(
    `mutation($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        userErrors { field message }
      }
    }`,
    {
      productId,
      variants: [
        {
          id: variant.id,
          price: product.price,
          compareAtPrice: product.compareAtPrice ?? null,
          inventoryItem: { sku: product.sku, tracked: true },
          inventoryPolicy: product.inventoryPolicy ?? 'DENY',
        },
      ],
    }
  );

  /* ---- inventory level ------------------------------------------- */

  const loc = await gql(`query { locations(first: 1) { nodes { id } } }`);
  const locationId = loc.locations.nodes[0].id;

  await gql(
    `mutation($input: InventorySetQuantitiesInput!) {
      inventorySetQuantities(input: $input) { userErrors { field message } }
    }`,
    {
      input: {
        name: 'available',
        reason: 'correction',
        ignoreCompareQuantity: true,
        quantities: [
          {
            inventoryItemId: variant.inventoryItem.id,
            locationId,
            quantity: product.inventory ?? 0,
          },
        ],
      },
    }
  );
}

/* ------------------------------------------------------------------ */

async function main() {
  const catalog = JSON.parse(await readFile(join(HERE, 'catalog.json'), 'utf8'));

  console.log(`Seeding ${STORE} (Admin API ${API_VERSION})`);

  await ensureDefinitions();

  console.log('\nCollections');
  const collectionIds = {};
  for (const col of catalog.collections) {
    collectionIds[col.handle] = await ensureCollection(col);
  }

  console.log('\nProducts');
  for (const product of catalog.products) {
    await seedProduct(product, collectionIds);
  }

  const edge = catalog.products.filter((p) => p.edgeCase);
  console.log(`\nDone. ${catalog.products.length} products, ${callCount} API calls.`);
  console.log('Edge cases seeded into the bestsellers collection:');
  for (const p of edge) console.log(`  ${p.edgeCase.padEnd(11)} ${p.title.slice(0, 60)}`);
}

main().catch((err) => {
  console.error('\nFailed:', err.message);
  process.exit(1);
});
