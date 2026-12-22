import { DeletedShops } from '../../../features/profile/components/DeletedShops';
import { SignInMethods } from '../../../features/auth/components/SignInMethods';
import { TwoFactorSettings } from '../../../features/auth/components/TwoFactorSettings';

export default function Page() {
  return (
    <div className="stack stack--wide">
      <div className="head">
        <h1>Cài đặt</h1>
      </div>
      <div className="page-cols">
        <DeletedShops />
        <SignInMethods />
        <TwoFactorSettings />
      </div>
    </div>
  );
}
