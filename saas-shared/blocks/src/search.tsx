/** Trang Tìm kiếm. Tìm trong nội dung đã tải nên ra kết quả ngay khi gõ, không gọi thêm API. */
import { ProductCard } from './blocks';
import { CATALOG_COPY } from './catalog';
import { searchContent, type BlockData } from './data';
import { Icon } from './icons';
import { NewsPage, ServiceList } from './pages';

export const SEARCH_COPY = {
  title: 'Tìm kiếm',
  clear: 'Xóa chữ đang tìm',
  start: 'Gõ tên món bạn cần tìm.',
  none: (q: string) => `Không tìm thấy “${q}”. Thử từ ngắn hơn.`,
  count: (n: number, q: string) => `${n} kết quả cho “${q}”`,
  services: 'Dịch vụ',
  products: 'Sản phẩm',
  news: 'Tin tức',
  seeServices: 'Xem tất cả dịch vụ',
} as const;

export function SearchPage({
  data,
  query,
  placeholder,
  onQuery,
  onOpen,
  onAdd,
  onService,
  onBook,
  onPost,
  onBrowse,
}: {
  data: BlockData;
  query: string;
  placeholder: string;
  onQuery: (query: string) => void;
  onOpen: (productId: string) => void;
  onAdd?: (productId: string) => void;
  onService: (serviceId: string) => void;
  onBook: (serviceId: string) => void;
  onPost: (postId: string) => void;
  onBrowse: (page: 'products' | 'services') => void;
}) {
  const q = query.trim();
  const { products, services, news } = searchContent(data, q);
  const total = products.length + services.length + news.length;
  const groups = [products, services, news].filter((g) => g.length).length;
  const browse = data.products?.length ? 'products' : data.services?.length ? 'services' : null;
  const heading = (text: string) => groups > 1 && <h2 className="blk-search__group">{text}</h2>;

  return (
    <div className="blk-search">
      <form className="blk-search__bar" role="search" onSubmit={(e) => (e.preventDefault(), (document.activeElement as HTMLElement | null)?.blur())}>
        <Icon name="search" size={18} />
        <input
          className="blk-search__input"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={100}
          // Mở lại từ trang chi tiết thì đã có chữ: không bật bàn phím che kết quả.
          autoFocus={!q}
          value={query}
          placeholder={placeholder}
          aria-label={placeholder || SEARCH_COPY.title}
          onChange={(e) => onQuery(e.target.value)}
        />
        {query && (
          <button type="button" className="blk-search__clear" aria-label={SEARCH_COPY.clear} onClick={() => onQuery('')}>
            ×
          </button>
        )}
      </form>
      <div className="blk-search__results">
        <p className="blk-search__count" role="status">
          {!q ? SEARCH_COPY.start : total ? SEARCH_COPY.count(total, q) : SEARCH_COPY.none(q)}
        </p>
        {products.length > 0 && (
          <>
            {heading(SEARCH_COPY.products)}
            <div className="blk-catalog__grid">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} onOpen={onOpen} onAdd={onAdd} />
              ))}
            </div>
          </>
        )}
        {services.length > 0 && (
          <>
            {heading(SEARCH_COPY.services)}
            <ServiceList services={services} onOpen={onService} onBook={onBook} />
          </>
        )}
        {news.length > 0 && (
          <>
            {heading(SEARCH_COPY.news)}
            <NewsPage news={news} onOpen={onPost} />
          </>
        )}
        {total === 0 && browse && (
          <button type="button" className="blk-button" onClick={() => onBrowse(browse)}>
            {browse === 'products' ? CATALOG_COPY.seeAll : SEARCH_COPY.seeServices}
          </button>
        )}
      </div>
    </div>
  );
}
