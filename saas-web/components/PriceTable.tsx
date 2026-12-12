import { addons, vnd } from '../content/pricing';

export function PriceTable() {
  return (
    <table className="price">
      <caption className="sr-only">Giá tiện ích, mỗi lần mua dùng 12 tháng</caption>
      <thead>
        <tr>
          <th scope="col">Tiện ích</th>
          <th scope="col">Giá cho 12 tháng</th>
        </tr>
      </thead>
      <tbody>
        {addons.map((a) => (
          <tr key={a.key}>
            <th scope="row">{a.name}</th>
            <td>{vnd(a.credit)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
