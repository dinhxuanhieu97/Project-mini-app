import { DeleteShop } from '../../../features/profile/components/DeleteShop';
import { ShippingSettings } from '../../../features/profile/components/ShippingSettings';
import { ShopProfile } from '../../../features/profile/components/ShopProfile';

export default function Page() {
  return (
    <div className="stack stack--wide">
      <ShopProfile />
      <ShippingSettings />
      <DeleteShop />
    </div>
  );
}
