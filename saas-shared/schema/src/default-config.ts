import type { AppConfigInput } from './app-config';

/** Cấu hình khởi tạo cho shop mới không chọn mẫu. */
export function defaultAppConfig(shopName: string): AppConfigInput {
  return {
    schemaVersion: 1,
    theme: { primaryColor: '#1677ff' },
    navigation: {
      items: [
        { page: 'home', label: 'Trang chủ' },
        { page: 'products', label: 'Sản phẩm' },
        { page: 'cart', label: 'Giỏ hàng' },
        { page: 'account', label: 'Cá nhân' },
      ],
    },
    pages: {
      home: {
        blocks: [
          { id: 'header', type: 'header', variant: 'h1', props: { title: shopName } },
          { id: 'banner', type: 'banner', variant: '16:9', props: {} },
          {
            id: 'products',
            type: 'product_grid',
            variant: 'grid-2',
            props: { title: 'Sản phẩm mới', source: { kind: 'latest', limit: 8 } },
          },
        ],
      },
    },
  };
}
