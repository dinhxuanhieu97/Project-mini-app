import { previewDishes, previewPrice, type PreviewDish } from '../content/order-preview';
import { Icon } from './Icon';

type PreviewScreen = 'menu' | 'cart' | 'confirmed';

const actionLabels = {
  menu: 'Thêm vào giỏ mẫu',
  cart: 'Xem xác nhận mẫu',
  confirmed: 'Về thực đơn',
} satisfies Record<PreviewScreen, string>;

interface Props {
  screen: PreviewScreen;
  dish: PreviewDish;
  onDishChange: (dish: PreviewDish) => void;
  onAction: () => void;
}

export function HomeOrderPreview({ screen, dish, onDishChange, onAction }: Props) {
  const menu = screen === 'menu';
  const confirmed = screen === 'confirmed';
  const amount = previewPrice(dish.price);
  return (
    <div className="home-device__panel">
      <div className="home-order__brand">
        <span className="home-order__mark" aria-hidden="true">B</span>
        <strong>Bếp Góc Phố</strong>
        <span className="home-order__sample">Đơn mẫu</span>
      </div>

      <div className="home-order__body">
        {confirmed ? (
          <>
            <div className="home-order__success">
              <span className="home-order__check"><Icon name="check" size={23} /></span>
              <h3>Đã đặt hàng</h3>
              <p>Bếp Góc Phố đã nhận đơn.</p>
            </div>
            <div className="home-order__receipt">
              <div className="home-order__code">
                <span>Mã đơn</span>
                <strong>DH-7K3D2Q</strong>
              </div>
              <div className="home-order__line">
                <span><strong>1 ×</strong> {dish.name}</span>
              </div>
              <div className="home-order__total">
                <span>Tổng cộng</span>
                <strong>{amount}</strong>
              </div>
              <p>Thanh toán khi nhận hàng</p>
            </div>
          </>
        ) : (
          <>
            <div className="home-order__intro">
              <h3>{menu ? 'Thực đơn' : 'Giỏ hàng'}</h3>
              <p>{menu ? 'Chọn món để thử đặt hàng.' : 'Kiểm tra món và số lượng trước khi đặt.'}</p>
            </div>
            {menu ? (
              <fieldset className="home-order__choices">
                <legend className="sr-only">Chọn một món</legend>
                {previewDishes.map((item) => (
                  <label key={item.id} className="home-order__choice">
                    <img src={item.image} alt="" width={160} height={160} />
                    <span>
                      <strong id={`preview-name-${item.id}`}>{item.name}</strong>
                      <span id={`preview-price-${item.id}`}>{previewPrice(item.price)}</span>
                    </span>
                    <input
                      type="radio"
                      name="preview-dish"
                      value={item.id}
                      checked={item.id === dish.id}
                      aria-labelledby={`preview-name-${item.id}`}
                      aria-describedby={`preview-price-${item.id}`}
                      onChange={() => onDishChange(item)}
                    />
                  </label>
                ))}
              </fieldset>
            ) : (
              <div className="home-order__item">
                <img src={dish.image} alt="" width={160} height={160} />
                <div>
                  <strong>{dish.name}</strong>
                  <div className="home-order__item-meta">
                    <span>{amount}</span>
                    <span><span className="sr-only">Số lượng </span><span aria-hidden="true">× </span>1</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="home-order__footer">
        {screen === 'cart' && <div className="home-order__total"><span>Tổng cộng</span><strong>{amount}</strong></div>}
        <button type="button" onClick={onAction}>
          {actionLabels[screen]} <Icon name="arrow" size={15} />
        </button>
      </div>
    </div>
  );
}
