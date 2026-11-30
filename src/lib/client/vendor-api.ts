import type { HttpTypes } from '@medusajs/types';

import type { CustomerGroupListResponse } from '../../types/customer-group';
import type { ExtendedAdminOrderResponse, OrderCommission } from '../../types/order';
import type { InventoryItemLocationLevel } from '../../types/inventory';
import type {
  ExtendedAdminProductListResponse,
  ExtendedAdminProductResponse,
  ExtendedAdminProductVariant,
  ProductAttributesResponse
} from '../../types/products';
import type { VendorPromotionRuleValueParams } from '../../types/promotion';
import { fetchQuery } from './client';
import { PanelResponseError } from './response-class';

/**
 * Curated thin typed client for `/vendor/*` (ADR-155 decision 1, v1.17.0
 * Story 10.2, FR-30, AD-74, DW-15-099).
 *
 * Every vendor-panel hook that used to go through the interim ADR-131 facade
 * now calls `vendorApi` from this module, which lives INSIDE the typed
 * transport boundary (`src/lib/client/`) and routes every request through
 * `fetchQuery` (bearer token + publishable key + optional `x-seller-id`).
 * Each method names exactly one backend route, so the route inventory
 * (`_grow/tools/validate_vendor_panel_route_inventory.py`) resolves every
 * consumer to a literal `/vendor/*` path, and the sunset gate
 * (`_grow/tools/validate_typed_client_sunset_blocking.py`) keeps the old
 * facade from coming back.
 *
 * The `@mercurjs/vendor` UI re-exports the facade carried had zero consumers
 * and were dropped with it.
 */

type VendorQueryValue = string | number | boolean | string[] | object | null | undefined;

type VendorQuery = Record<string, VendorQueryValue>;

type VendorFetchOptions<TBody extends object = object, TQuery = unknown> = {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  body?: TBody;
  query?: TQuery;
};

// `body` is constrained to `object` so it serialises through `fetchQuery`
// without unsafe widening; `query` is preserved as `TQuery` (caller-declared
// typed params, e.g. `AdminProductListParams`) and only widened to
// `fetchQuery`'s transport signature at the boundary.
//
// v1.17.0 Story 10.2 fix r2 (ADR-155 decision 4): the response is no longer
// narrowed with a Promise type cast. Every vendor route
// answers with a JSON object, so the payload is VALIDATED at runtime by
// `isVendorPayload` (non-null, non-array object) and only then typed as the
// caller's `TResponse`; anything else (a bare value, `null`, or the
// `undefined` that `fetchQuery` returns after an expired-session redirect) is a
// `PanelResponseError` of class `bad_format` instead of a silently mistyped value.
export const isVendorPayload = <TResponse>(payload: unknown): payload is TResponse =>
  typeof payload === 'object' && payload !== null && !Array.isArray(payload);

const vendorFetch = async <TResponse, TBody extends object = object, TQuery = unknown>({
  method,
  path,
  body,
  query
}: VendorFetchOptions<TBody, TQuery>): Promise<TResponse> => {
  const payload: unknown = await fetchQuery(path, {
    method,
    body,
    query: query as Record<string, string | number | object> | undefined
  });
  if (!isVendorPayload<TResponse>(payload)) {
    throw new PanelResponseError({
      status: 200,
      responseClass: 'bad_format',
      message: `${method} ${path}: odpowiedz backendu nie jest obiektem JSON`
    });
  }
  return payload;
};

export type ProductVariantsListResponse = {
  variants: ExtendedAdminProductVariant[];
  count: number;
  offset: number;
  limit: number;
};

type BatchRemovePromotionRulesReq = {
  rules: string[];
};

/**
 * Typed `/vendor/*` client singleton: one method per backend route.
 */
export const vendorApi = {
  products: {
    options: {
      create: (productId: string, payload: HttpTypes.AdminCreateProductOption) =>
        vendorFetch<unknown, HttpTypes.AdminCreateProductOption>({
          method: 'POST',
          path: `/vendor/products/${productId}/options`,
          body: payload
        }),
      update: (productId: string, optionId: string, payload: HttpTypes.AdminUpdateProductOption) =>
        vendorFetch<unknown, HttpTypes.AdminUpdateProductOption>({
          method: 'POST',
          path: `/vendor/products/${productId}/options/${optionId}`,
          body: payload
        }),
      delete: (productId: string, optionId: string) =>
        vendorFetch<unknown>({
          method: 'DELETE',
          path: `/vendor/products/${productId}/options/${optionId}`
        })
    },
    variants: {
      list: (
        productId: string,
        query?: Record<string, string | number | boolean | string[] | object | undefined>
      ) =>
        vendorFetch<ProductVariantsListResponse>({
          method: 'GET',
          path: `/vendor/products/${productId}/variants`,
          query
        }),
      create: (productId: string, payload: HttpTypes.AdminCreateProductVariant) =>
        vendorFetch<unknown, HttpTypes.AdminCreateProductVariant>({
          method: 'POST',
          path: `/vendor/products/${productId}/variants`,
          body: payload
        }),
      update: (
        productId: string,
        variantId: string,
        payload: HttpTypes.AdminUpdateProductVariant | Record<string, unknown>
      ) =>
        vendorFetch<unknown, HttpTypes.AdminUpdateProductVariant | Record<string, unknown>>({
          method: 'POST',
          path: `/vendor/products/${productId}/variants/${variantId}`,
          body: payload
        }),
      delete: (
        productId: string,
        variantId: string
      ): Promise<HttpTypes.AdminProductVariantDeleteResponse> =>
        vendorFetch<HttpTypes.AdminProductVariantDeleteResponse>({
          method: 'DELETE',
          path: `/vendor/products/${productId}/variants/${variantId}`
        })
    },
    retrieve: <TResponse = ExtendedAdminProductResponse>(id: string, query?: VendorQuery) =>
      vendorFetch<TResponse>({
        method: 'GET',
        path: `/vendor/products/${id}`,
        query
      }),
    list: (query?: HttpTypes.AdminProductListParams & { tag_id?: string | string[] }) =>
      vendorFetch<ExtendedAdminProductListResponse>({
        method: 'GET',
        path: '/vendor/products',
        query
      }),
    create: (payload: unknown) =>
      vendorFetch<HttpTypes.AdminProductResponse, object>({
        method: 'POST',
        path: '/vendor/products',
        body: payload as object
      }),
    update: (
      id: string,
      payload: HttpTypes.AdminUpdateProduct & {
        additional_data?: { values: Record<string, string>[] };
      }
    ) =>
      vendorFetch<HttpTypes.AdminProductResponse, typeof payload>({
        method: 'POST',
        path: `/vendor/products/${id}`,
        body: payload
      }),
    delete: (id: string): Promise<HttpTypes.AdminProductDeleteResponse> =>
      vendorFetch<HttpTypes.AdminProductDeleteResponse>({
        method: 'DELETE',
        path: `/vendor/products/${id}`
      }),
    applicableAttributes: (id: string, query?: VendorQuery) =>
      vendorFetch<ProductAttributesResponse>({
        method: 'GET',
        path: `/vendor/products/${id}/applicable-attributes`,
        query: { fields: '+is_required', ...query }
      }),
    export: (
      payload: HttpTypes.AdminExportProductRequest,
      query?: HttpTypes.AdminProductListParams
    ) =>
      vendorFetch<HttpTypes.AdminExportProductResponse & { url: string }, typeof payload>({
        method: 'POST',
        path: '/vendor/products/export',
        body: payload,
        query
      })
  },
  inventoryItems: {
    list: (query?: HttpTypes.AdminInventoryItemsParams) =>
      vendorFetch<HttpTypes.AdminInventoryItemListResponse>({
        method: 'GET',
        path: '/vendor/inventory-items',
        query
      }),
    retrieve: (id: string, query?: VendorQuery) =>
      vendorFetch<HttpTypes.AdminInventoryItemResponse>({
        method: 'GET',
        path: `/vendor/inventory-items/${id}`,
        query
      }),
    update: (id: string, payload: HttpTypes.AdminUpdateInventoryItem) =>
      vendorFetch<HttpTypes.AdminInventoryItemResponse, typeof payload>({
        method: 'POST',
        path: `/vendor/inventory-items/${id}`,
        body: payload
      }),
    delete: (id: string) =>
      vendorFetch<HttpTypes.AdminInventoryItemDeleteResponse>({
        method: 'DELETE',
        path: `/vendor/inventory-items/${id}`
      }),
    locationLevels: {
      list: (inventoryItemId: string, query?: VendorQuery) =>
        vendorFetch<
          HttpTypes.AdminInventoryLevelListResponse & {
            location_levels: InventoryItemLocationLevel[];
          }
        >({
          method: 'GET',
          path: `/vendor/inventory-items/${inventoryItemId}/location-levels`,
          query
        }),
      update: (
        inventoryItemId: string,
        locationId: string,
        payload: HttpTypes.AdminUpdateInventoryLevel
      ) =>
        vendorFetch<HttpTypes.AdminInventoryItemResponse, typeof payload>({
          method: 'POST',
          path: `/vendor/inventory-items/${inventoryItemId}/location-levels/${locationId}`,
          body: payload
        }),
      delete: (inventoryItemId: string, locationId: string) =>
        vendorFetch<HttpTypes.AdminInventoryLevelDeleteResponse>({
          method: 'DELETE',
          path: `/vendor/inventory-items/${inventoryItemId}/location-levels/${locationId}`
        }),
      batchForItem: (
        inventoryItemId: string,
        payload: HttpTypes.AdminBatchInventoryItemLocationLevels
      ) =>
        vendorFetch<HttpTypes.AdminBatchInventoryItemLocationLevelsResponse, typeof payload>({
          method: 'POST',
          path: `/vendor/inventory-items/${inventoryItemId}/location-levels/batch`,
          body: payload
        }),
      batch: (payload: HttpTypes.AdminBatchInventoryItemsLocationLevels) =>
        vendorFetch<HttpTypes.AdminBatchInventoryItemsLocationLevelsResponse, typeof payload>({
          method: 'POST',
          path: '/vendor/inventory-items/location-levels/batch',
          body: payload
        })
    }
  },
  customerGroups: {
    retrieve: (id: string, query?: VendorQuery) =>
      vendorFetch<HttpTypes.AdminCustomerGroupResponse>({
        method: 'GET',
        path: `/vendor/customer-groups/${id}`,
        query
      }),
    list: () =>
      vendorFetch<CustomerGroupListResponse>({
        method: 'GET',
        path: '/vendor/customer-groups'
      }),
    create: (payload: HttpTypes.AdminCreateCustomerGroup) =>
      vendorFetch<HttpTypes.AdminCustomerGroupResponse, typeof payload>({
        method: 'POST',
        path: '/vendor/customer-groups',
        body: payload
      }),
    update: (id: string, payload: HttpTypes.AdminUpdateCustomerGroup) =>
      vendorFetch<HttpTypes.AdminCustomerGroupResponse, typeof payload>({
        method: 'POST',
        path: `/vendor/customer-groups/${id}`,
        body: payload
      }),
    delete: (id: string) =>
      vendorFetch<HttpTypes.AdminCustomerGroupDeleteResponse>({
        method: 'DELETE',
        path: `/vendor/customer-groups/${id}`
      }),
    customers: {
      add: (id: string, payload: HttpTypes.AdminBatchLink['add']) =>
        vendorFetch<HttpTypes.AdminCustomerGroupResponse, { add: HttpTypes.AdminBatchLink['add'] }>(
          {
            method: 'POST',
            path: `/vendor/customer-groups/${id}/customers`,
            body: { add: payload }
          }
        ),
      remove: (id: string, payload: HttpTypes.AdminBatchLink['remove']) =>
        vendorFetch<
          HttpTypes.AdminCustomerGroupResponse,
          { remove: HttpTypes.AdminBatchLink['remove'] }
        >({
          method: 'POST',
          path: `/vendor/customer-groups/${id}/customers`,
          body: { remove: payload }
        })
    }
  },
  orders: {
    retrieve: <TResponse = ExtendedAdminOrderResponse>(id: string, query?: VendorQuery) =>
      vendorFetch<TResponse>({
        method: 'GET',
        path: `/vendor/orders/${id}`,
        query
      }),
    commission: (id: string, query?: VendorQuery) =>
      vendorFetch<OrderCommission>({
        method: 'GET',
        path: `/vendor/orders/${id}/commission`,
        query
      }),
    list: (query?: HttpTypes.AdminOrderFilters) =>
      vendorFetch<HttpTypes.AdminOrderListResponse>({
        method: 'GET',
        path: '/vendor/orders',
        query
      }),
    changes: (id: string) =>
      vendorFetch<HttpTypes.AdminOrderChangesResponse>({
        method: 'GET',
        path: `/vendor/orders/${id}/changes`
      }),
    fulfillments: {
      create: (orderId: string, payload: HttpTypes.AdminCreateOrderFulfillment) =>
        vendorFetch<HttpTypes.AdminOrderResponse, typeof payload>({
          method: 'POST',
          path: `/vendor/orders/${orderId}/fulfillments`,
          body: payload
        }),
      createShipment: (
        orderId: string,
        fulfillmentId: string,
        payload: HttpTypes.AdminCreateOrderShipment
      ) =>
        vendorFetch<{ order: HttpTypes.AdminOrder }, typeof payload>({
          method: 'POST',
          path: `/vendor/orders/${orderId}/fulfillments/${fulfillmentId}/shipments`,
          body: payload
        }),
      markAsDelivered: (orderId: string, fulfillmentId: string) =>
        vendorFetch<{ order: HttpTypes.AdminOrder }>({
          method: 'POST',
          path: `/vendor/orders/${orderId}/fulfillments/${fulfillmentId}/mark-as-delivered`
        })
    },
    cancel: (orderId: string) =>
      vendorFetch<HttpTypes.AdminOrderResponse>({
        method: 'POST',
        path: `/vendor/orders/${orderId}/cancel`
      }),
    complete: (orderId: string) =>
      vendorFetch<HttpTypes.AdminOrderResponse>({
        method: 'POST',
        path: `/vendor/orders/${orderId}/complete`
      })
  },
  promotions: {
    retrieve: (id: string) =>
      vendorFetch<HttpTypes.AdminPromotionResponse>({
        method: 'GET',
        path: `/vendor/promotions/${id}`,
        query: { fields: '+status' }
      }),
    rules: (id: string, ruleType: string, query?: HttpTypes.AdminGetPromotionRuleParams) =>
      vendorFetch<HttpTypes.AdminPromotionRuleListResponse>({
        method: 'GET',
        path: `/vendor/promotions/${id}/${ruleType}`,
        query
      }),
    list: (query?: HttpTypes.AdminGetPromotionsParams) =>
      vendorFetch<HttpTypes.AdminPromotionListResponse>({
        method: 'GET',
        path: '/vendor/promotions',
        query
      }),
    ruleAttributes: (ruleType: string, promotionType?: string) =>
      vendorFetch<HttpTypes.AdminRuleAttributeOptionsListResponse>({
        method: 'GET',
        path: `/vendor/promotions/rule-attribute-options/${ruleType}`,
        query: { promotion_type: promotionType }
      }),
    ruleValues: (ruleType: string, ruleValue: string, query?: VendorPromotionRuleValueParams) =>
      vendorFetch<HttpTypes.AdminRuleValueOptionsListResponse>({
        method: 'GET',
        path: `/vendor/promotions/rule-value-options/${ruleType}/${ruleValue}`,
        query
      }),
    delete: (id: string) =>
      vendorFetch<HttpTypes.DeleteResponse<'promotion'>>({
        method: 'DELETE',
        path: `/vendor/promotions/${id}`
      }),
    create: (
      payload: HttpTypes.AdminCreatePromotion & {
        status: 'active' | 'draft' | 'inactive';
      }
    ) =>
      vendorFetch<HttpTypes.AdminPromotionResponse, typeof payload>({
        method: 'POST',
        path: '/vendor/promotions',
        body: payload
      }),
    update: (id: string, payload: HttpTypes.AdminUpdatePromotion) =>
      vendorFetch<HttpTypes.AdminPromotionResponse, typeof payload>({
        method: 'POST',
        path: `/vendor/promotions/${id}`,
        body: payload
      }),
    removeFromCampaign: (promotionId: string) =>
      vendorFetch<HttpTypes.AdminPromotionResponse, { campaign_id: null }>({
        method: 'POST',
        path: `/vendor/promotions/${promotionId}`,
        body: { campaign_id: null }
      }),
    rulesBatch: {
      add: (id: string, ruleType: string, payload: HttpTypes.BatchAddPromotionRulesReq) =>
        vendorFetch<
          HttpTypes.AdminPromotionResponse,
          { create: HttpTypes.BatchAddPromotionRulesReq['rules'] }
        >({
          method: 'POST',
          path: `/vendor/promotions/${id}/${ruleType}/batch`,
          body: { create: payload.rules }
        }),
      remove: (id: string, ruleType: string, payload: BatchRemovePromotionRulesReq) =>
        vendorFetch<
          HttpTypes.AdminPromotionResponse,
          { delete: BatchRemovePromotionRulesReq['rules'] }
        >({
          method: 'POST',
          path: `/vendor/promotions/${id}/${ruleType}/batch`,
          body: { delete: payload.rules }
        }),
      replace: async (
        id: string,
        ruleType: string,
        payload: HttpTypes.BatchUpdatePromotionRulesReq
      ) => {
        const { rules } = await vendorApi.promotions.rules(id, ruleType);
        const ruleIds = rules.map(rule => rule.id);

        await vendorFetch<HttpTypes.AdminPromotionResponse, { delete: string[] }>({
          method: 'POST',
          path: `/vendor/promotions/${id}/${ruleType}/batch`,
          body: { delete: ruleIds }
        });

        return vendorFetch<HttpTypes.AdminPromotionResponse, object>({
          method: 'POST',
          path: `/vendor/promotions/${id}/${ruleType}/batch`,
          body: {
            create: payload.rules.map(rule => ({
              attribute: rule.attribute,
              operator: rule.operator,
              values: rule.values
            }))
          }
        });
      }
    }
  }
} as const;
