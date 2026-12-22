import { DeleteShop } from '../../../features/profile/components/DeleteShop';
import { ShopProfile } from '../../../features/profile/components/ShopProfile';

export default function Page() {
  return (
    <div className="stack stack--wide">
      <ShopProfile />
      <DeleteShop />
    </div>
  );
}
