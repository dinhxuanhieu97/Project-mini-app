import { AboutPage, AccountPage, BottomNav, BranchesPage, CatalogPage, ChatBubble, HomePage, Icon, MenuList, NewsPage, PromotionsPage, openVouchers, retryImages, shownNav, SEARCH_COPY, SearchPage, ServiceDetail, accountMenu, stockLeft, themeVars, type BlockContext, type BlockData, type MenuItem } from '@saas/blocks';
import { chatInNavCenter, type Link, type OrderReceipt, type SystemPage } from '@saas/schema';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { announceOpened } from './embed';
import { BookingPlaced, BookingScreen, MyBookings, ServicesScreen } from './BookingScreens';
import { CartScreen } from './CartScreen';
import { CheckoutScreen } from './CheckoutScreen';
import { addToCart, cartCount, emptyCart, parseRefs, rememberOrder, saveCart, setQuantity, startCart, store, type Cart } from './cart';
import { loadContent } from './content';
import { loadLaunch, merchantIdFrom, previewFrom, type LaunchResult } from './launch';
import { DEMO_BANNER, DEMO_BLOCKED, demoPost, demoProduct, loadTemplate, templateFrom, type TemplateDemo } from './template-demo';
import { INITIAL_NAV, back, current, go, openLink, tab } from './navigation';
import { EMPTY_CUSTOMER, type PickupChoice } from './order';
import { feedbackKey, newDraft, type FeedbackDraft } from './feedback';
import { FEEDBACK_COPY, FeedbackScreen, FeedbackSent, MyFeedbackScreen } from './FeedbackScreens';
import { forget, lookupKey, parseSaved, remember, type SavedLookup } from './lookup';
import { LookupScreen } from './LookupScreen';
import { OrderPlaced, OrdersScreen } from './OrderScreens';
import { PostScreen } from './PostScreen';
import { PrivacyScreen } from './PrivacyScreen';
import { ProductScreen } from './ProductScreen';
import { ACCOUNT_COPY, CART_COPY, SERVICE_COPY } from './shop-copy';
import { ordersCopy, sellsServicesOnly } from './shop-kind';
import { createBackGuard } from './history';
import { callShopPhone, chatOA, followOA, isInZalo, oaMessage } from './zmp';

const ZaloDiagnostics = import.meta.env.MODE === 'zalo' && import.meta.env.VITE_ZALO_DIAG === '1'
  ? lazy(() => import('./ZaloDiagnostics'))
  : null;
/** Chỉ có trong bản thử Zalo bật cờ; dùng ở tab Cá nhân và ở màn lỗi mở app. */
const zaloDiagnostics = ZaloDiagnostics && <Suspense fallback={null}><ZaloDiagnostics /></Suspense>;

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4100';

const PAGE_TITLES: Record<SystemPage, string> = {
  home: 'Trang chủ',
  products: 'Sản phẩm',
  services: 'Dịch vụ',
  news: 'Tin tức',
  cart: 'Giỏ hàng',
  account: 'Cá nhân',
  promotions: 'Ưu đãi',
  branches: 'Chi nhánh',
  orders: 'Đơn hàng',
  about: 'Giới thiệu',
  feedback: 'Phản ánh',
  lookup: 'Tra cứu hồ sơ',
};

const ERRORS: Record<Exclude<LaunchResult, { ok: true }>['reason'], { title: string; body: string }> = {
  missing_merchant: { title: 'Thiếu mã cửa hàng', body: 'Mở Mini App bằng đường dẫn có ?merchantId=<mã cửa hàng>.' },
  template_missing: { title: 'Không tìm thấy mẫu', body: 'Mẫu này không còn trong Kho mẫu. Quay lại Kho mẫu để chọn mẫu khác.' },
  preview_expired: { title: 'Mã xem thử đã hết hạn', body: 'Về trang Tổng quan, tìm thẻ “Mở cho khách trên Zalo” và bấm “Tạo mã mới” để quét lại.' },
  not_published: { title: 'Cửa hàng chưa mở', body: 'Bạn quay lại sau nhé.' },
  incompatible: { title: 'Cần cập nhật Mini App', body: 'Cấu hình của cửa hàng dùng tính năng mà phiên bản này chưa hỗ trợ.' },
  network: { title: 'Không kết nối được', body: 'Kiểm tra kết nối mạng rồi thử lại.' },
  server: { title: 'Có lỗi xảy ra', body: 'Máy chủ đang gặp sự cố. Vui lòng thử lại sau.' },
};

/** Hai nút của Zalo OA: gọi zmp-sdk với mã OA của shop; không làm được thì báo đúng lý do (S100). */
async function handleOALink(link: Link, oaId: string | undefined, showToast: (msg: string) => void): Promise<void> {
  if (link.kind !== 'follow_oa' && link.kind !== 'chat_oa') return;
  const r = link.kind === 'follow_oa' ? await followOA(oaId) : await chatOA(oaId);
  const msg = oaMessage(link.kind, r);
  if (msg) showToast(msg);
}

export function App() {
  // Mô hình A (ADR-001 D1b): app riêng của một shop đóng gói sẵn mã shop lúc build.
  const merchantId = useMemo(() => merchantIdFrom(window.location.search) ?? merchantIdFrom(`?merchantId=${import.meta.env.VITE_MERCHANT_ID ?? ''}`), []);
  const preview = useMemo(() => previewFrom(window.location.search), []);
  // Xem mẫu (S336): có `?mau=` thì không mở cửa hàng nào.
  const templateSlug = useMemo(() => templateFrom(window.location.search), []);
  const [demo, setDemo] = useState<TemplateDemo>();
  /** Không ghi giỏ vào bộ nhớ máy khi xem thử bản nháp hay xem mẫu. */
  const ephemeral = preview !== null || templateSlug !== null;
  const [result, setResult] = useState<LaunchResult | null>(null);
  const onPreviewExpired = useCallback(() => setResult({ ok: false, reason: 'preview_expired' }), []);
  const [data, setData] = useState<BlockData>();
  const oaId = data?.profile?.zaloOaId;
  /** Shop chỉ nhận liên hệ: không giá, không giỏ hàng (S508). */
  const contactOnly = !!data?.contactOnly;
  const [contentLoading, setContentLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [nav, setNav] = useState(INITIAL_NAV);
  const view = current(nav);
  // Nút back của Zalo/Android đi qua lịch sử trình duyệt: lùi một màn trong app thay vì thoát (S16).
  const guard = useMemo(() => createBackGuard(window.history), []);
  const depth = useRef(nav.stack.length);
  // Bảng chọn mã giảm giá tính là một lớp: nút lùi của máy đóng bảng trước, rồi mới rời màn Đặt hàng.
  const [picking, setPicking] = useState(false);
  const sheet = useRef(picking);
  sheet.current = picking;
  depth.current = nav.stack.length;
  useEffect(() => guard.sync(nav.stack.length), [guard, nav.stack.length, picking]);
  useEffect(() => {
    const onPop = () => {
      if (!guard.onPop(depth.current)) return;
      if (sheet.current) setPicking(false);
      else setNav(back);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [guard]);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => announceOpened(), []);
  useEffect(() => retryImages(document), []);
  const [toast, setToast] = useState<{ message: string; cart?: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setData(undefined);
    setContentLoading(true);
    if (templateSlug !== null) {
      void loadTemplate(API_URL, templateSlug).then(({ result: r, demo: d }) => {
        if (cancelled) return;
        setResult(r);
        setDemo(d);
        setData(d?.data);
        setContentLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    void loadLaunch(API_URL, merchantId, fetch, preview).then((r) => {
      if (cancelled) return;
      setResult(r);
      // Giao diện hiện ngay; nội dung đến sau và thay khung chờ.
      if (r.ok) {
        void loadContent(API_URL, r.launch.merchant.id, fetch, preview).then((d) => {
          if (cancelled) return;
          if (d === 'preview_expired') onPreviewExpired();
          else setData(d);
          setContentLoading(false);
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [merchantId, preview, templateSlug, attempt, onPreviewExpired]);

  // Đổi trang thì cuộn về đầu.
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [nav]);

  useEffect(() => {
    if (result?.ok) document.title = result.launch.merchant.name;
  }, [result]);

  // Giỏ và các đơn đã đặt lưu riêng cho từng cửa hàng trên thiết bị.
  const shopKey = templateSlug !== null ? `mau-${templateSlug}` : merchantId;
  const cartKey = `saas.cart.${shopKey}`;
  const ordersKey = `saas.orders.${shopKey}`;
  // Bản xem thử không ghi giỏ vào bộ nhớ của bản công khai (S209).
  const [cart, setCart] = useState<Cart>(() => startCart(store.get(cartKey), ephemeral));
  const [orderRefs, setOrderRefs] = useState(() => parseRefs(store.get(ordersKey)));
  const [customer, setCustomer] = useState(EMPTY_CUSTOMER);
  const [pickup, setPickup] = useState<PickupChoice>({});
  // Mã giảm giá khách chọn ở trang Ưu đãi hoặc màn Đặt hàng, giữ tới khi đặt xong hoặc đóng app.
  const [voucher, setVoucher] = useState<string>();
  const bookingsKey = `saas.bookings.${shopKey}`;
  const [bookingRefs, setBookingRefs] = useState(() => parseRefs(store.get(bookingsKey)));
  useEffect(() => {
    if (templateSlug === null) store.set(bookingsKey, bookingRefs);
  }, [bookingsKey, bookingRefs, templateSlug]);
  const [bookingNote, setBookingNote] = useState('');
  // Phản ánh đã gửi (mã gửi) và bản đang soạn: soạn dở rồi mở Chính sách dữ liệu, quay lại vẫn còn chữ (S337).
  const fbKey = feedbackKey(merchantId ?? '');
  const [feedbackRefs, setFeedbackRefs] = useState(() => parseRefs(store.get(fbKey)));
  useEffect(() => store.set(fbKey, feedbackRefs), [fbKey, feedbackRefs]);
  const [feedbackDraft, setFeedbackDraft] = useState<FeedbackDraft>(() => newDraft());
  // Hồ sơ đã tra trên máy (mã, 4 số cuối, tên thủ tục) để bấm Xem lại (S345). Xem thử và xem mẫu không ghi gì vào máy.
  const lkKey = lookupKey(merchantId ?? '');
  const [savedLookups, setSavedLookups] = useState<SavedLookup[]>(() => {
    try {
      return parseSaved(JSON.parse(store.get(lkKey) ?? '[]'));
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (!ephemeral) store.set(lkKey, savedLookups);
  }, [lkKey, savedLookups, ephemeral]);
  useEffect(() => {
    saveCart(store, cartKey, cart, ephemeral);
  }, [cartKey, cart, ephemeral]);
  // Xem mẫu không có đơn thật nên không ghi gì vào máy.
  useEffect(() => {
    if (templateSlug === null) store.set(ordersKey, orderRefs);
  }, [ordersKey, orderRefs, templateSlug]);

  const showToast = (message: string, cartAction?: boolean) => {
    setToast({ message, cart: cartAction });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  };

  // Vào giỏ (bằng nút, menu hay nút lùi) thì bỏ thông báo của màn trước, vì nó nằm đè lên nút Đặt hàng.
  useEffect(() => {
    if (view.page === 'cart') setToast(null);
  }, [view.page]);

  const addProduct = (id: string, name?: string, variant?: { id: string; name: string }, shown?: number) => {
    const listed = data?.products?.find((p) => p.id === id);
    // Từ danh sách khách chưa chọn được biến thể: mở trang sản phẩm để chọn.
    if (!variant && listed?.variants?.length) {
      showToast(CART_COPY.pickVariant);
      openProduct(id);
      return;
    }
    // Trang sản phẩm vừa tải số mới nhất (`shown`); từ danh sách thì theo nội dung đang có.
    const left = shown ?? (listed && stockLeft(listed, variant?.id));
    const r = addToCart(cart, { id, name: name ?? listed?.name ?? 'Sản phẩm', ...(variant ? { variant } : {}), left });
    setCart(r.cart);
    if (r.short) showToast(left ? CART_COPY.allInCart(left) : CART_COPY.soldOutToast, !!left);
    else showToast(r.added ? CART_COPY.added : CART_COPY.full, true);
  };

  /** Chỉ tải lại nội dung (giá, hàng còn bán), giữ nguyên màn hình đang mở. */
  const refreshContent = () => {
    if (!result?.ok || result.launch.demo) return;
    void loadContent(API_URL, result.launch.merchant.id, fetch, preview).then((data) => {
      if (data === 'preview_expired') onPreviewExpired();
      else if (data) setData(data);
    });
  };

  /** Lần tải đầu bị lỗi: tải lại nội dung, giữ nguyên màn đang mở và khung chờ trong lúc đợi (S445). */
  const retryContent = () => {
    if (!result?.ok || contentLoading) return;
    setContentLoading(true);
    void loadContent(API_URL, result.launch.merchant.id, fetch, preview).then((d) => {
      if (d === 'preview_expired') onPreviewExpired();
      else setData(d);
      setContentLoading(false);
    });
  };

  const placed = (ref: string, receipt: OrderReceipt) => {
    setOrderRefs((r) => rememberOrder(r, ref));
    setCart(emptyCart());
    setVoucher(undefined);
    // Đơn vừa trừ tồn kho: tải lại để danh sách hiện đúng số còn.
    refreshContent();
    setNav({ stack: [...INITIAL_NAV.stack, { page: 'ordered', ref, receipt }] });
  };

  const blockPreviewPlacement = () => {
    if (!result?.ok) return false;
    if (result.launch.demo) {
      showToast(DEMO_BLOCKED);
      return true;
    }
    if (!result.launch.preview) return false;
    showToast('Đang xem thử nên chưa đặt được. Xuất bản để khách đặt hàng.');
    return true;
  };
  const localProduct = useMemo(() => (demo ? (id: string) => demoProduct(demo, id) : undefined), [demo]);
  const localPost = useMemo(() => (demo ? (id: string) => demoPost(demo, id) : undefined), [demo]);

  const book = (serviceId: string) => {
    if (!blockPreviewPlacement()) setNav((n) => go(n, { page: 'booking', serviceId }));
  };

  const callShop = () =>
    void callShopPhone(data?.profile?.phone, (href) => window.location.assign(href)).then((message) => {
      if (message) showToast(message);
    });

  const ctx: BlockContext = {
    data,
    contentState: contentLoading ? 'loading' : data ? undefined : 'failed',
    onRetry: retryContent,
    onAddToCart: contactOnly ? undefined : (id) => addProduct(id),
    onBook: book,
    onSearch: () => setNav((n) => go(n, { page: 'search', query: '' })),
    onAsk: oaId ? () => void handleOALink({ kind: 'chat_oa' }, oaId, (msg) => showToast(msg)) : undefined,
    onNavigate: (link) => {
      // Nút trỏ về đúng trang đang mở thì không chồng thêm một lớp vào lịch sử.
      if (link.kind === 'page' && link.page === view.page) return;
      if (link.kind === 'call') {
        callShop();
        return;
      }
      // Liên kết tới Giỏ hàng đặt từ trước khi shop chuyển sang chỉ nhận liên hệ.
      const next = openLink(contactOnly && link.kind === 'page' && link.page === 'cart' ? { kind: 'page', page: 'products' } : link);
      if (next) setNav((n) => go(n, next));
      else void handleOALink(link, oaId, (msg) => showToast(msg));
    },
  };
  const openProduct = (id: string) => setNav((n) => go(n, { page: 'product', id }));

  if (!result) {
    return (
      <div className="rt-frame blk-root">
        <div className="rt-center" role="status">
          <div className="rt-spinner" aria-hidden="true" />
          Đang tải…
        </div>
      </div>
    );
  }

  if (!result.ok) {
    // Shop tạm ngưng cũng trả 404 khi mở app. Chỉ tra các biên nhận đã lưu cho shop này.
    if (result.reason === 'not_published' && merchantId && !ephemeral && orderRefs.length > 0 && isInZalo()) {
      return (
        <div className="rt-frame blk-root">
          <div className="rt-pagebar">
            <h1>Đơn hàng</h1>
          </div>
          <p className="rt-section blk-note">Cửa hàng hiện chưa mở để đặt hàng.</p>
          <OrdersScreen apiUrl={API_URL} merchantId={merchantId} refs={orderRefs} copy={ordersCopy(false)} codOnly />
          <div className="rt-buybar">
            <button type="button" className="blk-button rt-button--ghost blk-button--block" onClick={() => setAttempt((n) => n + 1)}>
              Mở lại cửa hàng
            </button>
          </div>
        </div>
      );
    }
    const e = ERRORS[result.reason];
    return (
      <div className="rt-frame blk-root">
        <div className="rt-center" role="alert">
          <h1 className="rt-error__title">{e.title}</h1>
          <p className="rt-error__body">{e.body}</p>
          {import.meta.env.DEV && result.detail && <pre className="rt-error__detail">{result.detail}</pre>}
          {(result.reason === 'network' || result.reason === 'server' || result.reason === 'not_published') && (
            <button type="button" className="blk-button" onClick={() => setAttempt((n) => n + 1)}>
              Thử lại
            </button>
          )}
        </div>
        {/* Gọi API lỗi thì không vào được tab Cá nhân, nên đo ngay tại đây (S502). */}
        {zaloDiagnostics && <div className="rt-diag-slot">{zaloDiagnostics}</div>}
      </div>
    );
  }

  const { config, merchant } = result.launch;
  const navigation = shownNav(config.navigation, contactOnly);
  const orders = ordersCopy(sellsServicesOnly(config.navigation.items, data) || (contactOnly && !orderRefs.length));
  const title =
    view.page === 'product'
      ? 'Chi tiết sản phẩm'
      : view.page === 'checkout'
        ? 'Đặt hàng'
        : view.page === 'ordered'
          ? 'Đơn hàng'
          : view.page === 'booking' || view.page === 'booked'
            ? 'Đặt lịch'
            : view.page === 'post'
              ? 'Bài viết'
              : view.page === 'service'
                ? 'Chi tiết dịch vụ'
                : view.page === 'privacy'
                  ? ACCOUNT_COPY.privacy
                  : view.page === 'search'
                    ? SEARCH_COPY.title
                  : view.page === 'orders'
                    ? orders.title
                    : view.page === 'feedback-mine'
                      ? FEEDBACK_COPY.mine
                      : view.page === 'feedback-sent'
                        ? PAGE_TITLES.feedback
                        : PAGE_TITLES[view.page];
  const count = cartCount(cart);
  const openCart = () => setNav((n) => go(n, { page: 'cart' }));
  const browse = () => setNav(tab('products'));
  const openOrders = () => setNav((n) => go(n, { page: 'orders' }));
  const needsProducts = view.page === 'products' || view.page === 'cart' || view.page === 'checkout' || view.page === 'search';
  const needsServices = view.page === 'services' || view.page === 'service' || view.page === 'booking';
  const needsList = view.page === 'news' || view.page === 'promotions' || view.page === 'branches' || view.page === 'about';
  const needed = needsServices ? 'dịch vụ' : needsList ? PAGE_TITLES[view.page as SystemPage].toLocaleLowerCase('vi') : 'sản phẩm';
  // Biểu mẫu phản ánh có thanh nút riêng: chỉ giữ menu dưới khi Phản ánh là một tab.
  const feedbackTab = config.navigation.items.some((i) => i.page === 'feedback');
  const lookupTab = config.navigation.items.some((i) => i.page === 'lookup');
  const noNav = ['product', 'post', 'service', 'checkout', 'ordered', 'booking', 'booked', 'privacy', 'search', 'feedback-sent'].includes(view.page) || (view.page === 'feedback' && !feedbackTab) || (view.page === 'lookup' && !lookupTab);
  const openMyFeedback = () => setNav((n) => go(n, { page: 'feedback-mine' }));
  const openFeedback = () => setNav((n) => go(n, { page: 'feedback' }));
  const showsFeedback = feedbackRefs.length > 0 || feedbackTab;
  const showsLookup = lookupTab || savedLookups.length > 0 || JSON.stringify(config.pages.home).includes('"page":"lookup"');
  const openChat = () => void handleOALink({ kind: 'chat_oa' }, oaId, (msg) => showToast(msg));
  // Bản xem mẫu chưa nối OA vẫn cho thấy nút chat ở giữa thanh menu; cửa hàng thật phải nối OA mới hiện.
  const navChat = config.features.miniChat && (!!oaId || !!result.launch.demo);
  const openPrivacy = () => setNav((n) => go(n, { page: 'privacy' }));
  const services = () => setNav(tab('services'));
  const searchHint = String(config.pages.home.blocks.find((b) => b.type === 'header')?.props.searchPlaceholder ?? '');
  const openPage = (page: 'news' | 'promotions' | 'branches' | 'about') => setNav((n) => go(n, { page }));
  const branchItems: MenuItem[] = data?.branches?.length ? [{ icon: 'pin', label: PAGE_TITLES.branches, count: data.branches.length, onClick: () => openPage('branches') }] : [];
  const accountGroups = accountMenu({
    news: !!data?.news?.length,
    promotions: !!data?.promotions?.length || openVouchers(data?.vouchers).length > 0,
    branches: data?.branches?.length ?? 0,
    orders: orderRefs.length + bookingRefs.length,
    cart: count,
    contactOnly: contactOnly && !orderRefs.length,
    ...(showsFeedback ? { feedback: feedbackRefs.length } : {}),
    ...(showsLookup ? { lookup: savedLookups.length } : {}),
    open: (target) => {
      if (target === 'orders') openOrders();
      else if (target === 'feedback') openMyFeedback();
      else if (target === 'lookup') setNav((n) => go(n, { page: 'lookup' }));
      else if (target === 'cart') openCart();
      else if (target === 'privacy') openPrivacy();
      else if (target === 'chat') void handleOALink({ kind: 'chat_oa' }, oaId, (msg) => showToast(msg));
      else openPage(target);
    },
  });
  const service = view.page === 'service' ? data?.services?.find((s) => s.id === view.id) : undefined;
  return (
    <div className="rt-frame blk-root" style={themeVars(config.theme)}>
      {result.launch.preview && (
        <div className="rt-preview" role="status">
          Bản nháp xem thử, khách chưa thấy
        </div>
      )}
      {result.launch.demo && (
        <div className="rt-preview" role="status">
          {DEMO_BANNER}
        </div>
      )}
      {view.page !== 'home' && (
        <div className="rt-pagebar">
          <button type="button" aria-label="Quay lại" onClick={() => setNav(back)}>
            ‹
          </button>
          <h1>{title}</h1>
          {!contactOnly && (view.page === 'products' || view.page === 'product' || (view.page === 'search' && !!data?.products?.length)) && (
            <button type="button" className="rt-pagebar__cart" aria-label={`${CART_COPY.viewCart}, ${count} món`} onClick={openCart}>
              <Icon name="cart" size={22} />
              {count > 0 && <span className="blk-count">{count}</span>}
            </button>
          )}
        </div>
      )}
      {(needsProducts || needsServices || needsList) && !data ? (
        <div className="rt-center" role="status">
          {contentLoading ? (
            <>
              <div className="rt-spinner" aria-hidden="true" />
              Đang tải…
            </>
          ) : (
            <>
              Không tải được {needed}. Kiểm tra mạng rồi thử lại.
              <button type="button" className="blk-button" onClick={retryContent}>
                Thử lại
              </button>
            </>
          )}
        </div>
      ) : view.page === 'cart' ? (
        <CartScreen
          cart={cart}
          products={data!.products ?? []}
          onQuantity={(id, q) => setCart((c) => setQuantity(c, id, q))}
          onOpen={openProduct}
          onBrowse={browse}
          onOrders={openOrders}
          voucher={voucher}
          onDropVoucher={() => setVoucher(undefined)}
          onCheckout={() => {
            if (blockPreviewPlacement()) return;
            refreshContent();
            setNav((n) => go(n, { page: 'checkout' }));
          }}
        />
      ) : view.page === 'checkout' ? (
        <CheckoutScreen
          apiUrl={API_URL}
          merchantId={merchant.id}
          cart={cart}
          products={data!.products ?? []}
          branches={data!.branches ?? []}
          form={customer}
          onForm={setCustomer}
          choice={pickup}
          onChoice={setPickup}
          voucher={voucher}
          onVoucher={setVoucher}
          picking={picking}
          onPicking={setPicking}
          onStale={refreshContent}
          onBackToCart={() => setNav(back)}
          onPlaced={placed}
          onPrivacy={openPrivacy}
        />
      ) : view.page === 'ordered' ? (
        <OrderPlaced apiUrl={API_URL} merchantId={merchant.id} orderRef={view.ref} receipt={view.receipt} onOrders={openOrders} onBrowse={browse} />
      ) : view.page === 'orders' ? (
        <OrdersScreen apiUrl={API_URL} merchantId={merchant.id} refs={orderRefs} copy={orders} onBrowse={() => setNav(tab(orders.browsePage))} top={bookingRefs.length > 0 && <MyBookings apiUrl={API_URL} merchantId={merchant.id} refs={bookingRefs} hidePrice={contactOnly} />} />
      ) : view.page === 'services' ? (
        <ServicesScreen services={data!.services ?? []} onOpen={(id) => setNav((n) => go(n, { page: 'service', id }))} onBook={book} />
      ) : view.page === 'service' ? (
        service ? (
          <>
            <div className="rt-scroll">
              <ServiceDetail service={service} />
            </div>
            <div className="rt-buybar rt-buybar--split">
              <button type="button" className="blk-button blk-button--block rt-button--ghost" onClick={() => void handleOALink({ kind: 'chat_oa' }, oaId, (msg) => showToast(msg))}>
                {SERVICE_COPY.ask}
              </button>
              <button type="button" className="blk-button blk-button--block" onClick={() => book(service.id)}>
                {SERVICE_COPY.book}
              </button>
            </div>
          </>
        ) : (
          <div className="rt-center" role="alert">
            <h2 className="rt-error__title">{SERVICE_COPY.gone}</h2>
            <button type="button" className="blk-button" onClick={services}>
              {SERVICE_COPY.seeServices}
            </button>
          </div>
        )
      ) : view.page === 'feedback' ? (
        <FeedbackScreen
          apiUrl={API_URL}
          merchantId={merchant.id}
          blocked={result.launch.demo ? 'demo' : result.launch.preview ? 'preview' : undefined}
          draft={feedbackDraft}
          onDraft={setFeedbackDraft}
          mineCount={feedbackRefs.length}
          onMine={openMyFeedback}
          onHome={() => setNav(INITIAL_NAV)}
          onAsk={ctx.onAsk}
          onPrivacy={openPrivacy}
          onSent={(ref, receipt) => {
            setFeedbackRefs((r) => rememberOrder(r, ref));
            setFeedbackDraft((d) => newDraft(undefined, d));
            setNav({ stack: [...INITIAL_NAV.stack, { page: 'feedback-sent', ref, receipt }] });
          }}
        />
      ) : view.page === 'feedback-sent' ? (
        <FeedbackSent apiUrl={API_URL} merchantId={merchant.id} feedbackRef={view.ref} receipt={view.receipt} onMine={() => setNav({ stack: [...INITIAL_NAV.stack, { page: 'feedback-mine' }] })} onAnother={() => setNav({ stack: [...INITIAL_NAV.stack, { page: 'feedback' }] })} />
      ) : view.page === 'feedback-mine' ? (
        <MyFeedbackScreen apiUrl={API_URL} merchantId={merchant.id} refs={feedbackRefs} onNew={openFeedback} />
      ) : view.page === 'lookup' ? (
        <LookupScreen
          apiUrl={API_URL}
          merchantId={merchant.id}
          blocked={result.launch.demo ? 'demo' : result.launch.preview ? 'preview' : undefined}
          saved={savedLookups}
          onFound={(item) => setSavedLookups((list) => remember(list, item))}
          onForget={(code) => setSavedLookups((list) => forget(list, code))}
        />
      ) : view.page === 'privacy' ? (
        <PrivacyScreen shopName={merchant.name} />
      ) : view.page === 'post' ? (
        <PostScreen apiUrl={API_URL} merchantId={merchant.id} postId={view.id} preview={preview} onPreviewExpired={onPreviewExpired} onNews={() => setNav(tab('news'))} local={localPost} />
      ) : view.page === 'booking' ? (
        <BookingScreen
          key={view.serviceId}
          apiUrl={API_URL}
          merchantId={merchant.id}
          service={data!.services?.find((s) => s.id === view.serviceId)}
          form={{ name: customer.name, phone: customer.phone, note: bookingNote }}
          onForm={(f) => {
            setCustomer((c) => ({ ...c, name: f.name, phone: f.phone }));
            setBookingNote(f.note);
          }}
          onBrowse={services}
          onPrivacy={openPrivacy}
          onBooked={(ref, receipt) => {
            setBookingRefs((r) => rememberOrder(r, ref));
            setBookingNote('');
            setNav({ stack: [...INITIAL_NAV.stack, { page: 'booked', receipt }] });
          }}
        />
      ) : view.page === 'booked' ? (
        <BookingPlaced receipt={view.receipt} hidePrice={contactOnly} onMine={openOrders} onBrowse={services} />
      ) : view.page === 'product' ? (
        <ProductScreen
          apiUrl={API_URL}
          merchantId={merchant.id}
          productId={view.id}
          preview={preview}
          onPreviewExpired={onPreviewExpired}
          data={data}
          onOpen={openProduct}
          onBrowse={browse}
          onAdd={addProduct}
          onAsk={() => void handleOALink({ kind: 'chat_oa' }, oaId, (msg) => showToast(msg))}
          onCall={data?.profile?.phone ? callShop : undefined}
          local={localProduct}
        />
      ) : view.page === 'search' ? (
        <SearchPage
          data={data!}
          query={view.query}
          placeholder={searchHint}
          onQuery={(query) => setNav((n) => ({ ...n, stack: [...n.stack.slice(0, -1), { page: 'search', query }] }))}
          onOpen={openProduct}
          onAdd={contactOnly ? undefined : (id) => addProduct(id)}
          onService={(id) => setNav((n) => go(n, { page: 'service', id }))}
          onBook={book}
          onPost={(id) => setNav((n) => go(n, { page: 'post', id }))}
          onBrowse={(page) => setNav(tab(page))}
        />
      ) : view.page === 'products' ? (
        <CatalogPage
          data={data!}
          categoryId={view.categoryId ?? null}
          onCategory={(categoryId) => setNav((n) => ({ ...n, stack: [...n.stack.slice(0, -1), { page: 'products', categoryId }] }))}
          onOpen={openProduct}
          onAdd={contactOnly ? undefined : (id) => addProduct(id)}
        />
      ) : (
        <div className="rt-scroll" ref={scroller}>
          {view.page === 'home' ? (
            <HomePage config={config} ctx={ctx} />
          ) : view.page === 'news' ? (
            <NewsPage news={data!.news ?? []} onOpen={(id) => ctx.onNavigate({ kind: 'post', id })} />
          ) : view.page === 'promotions' ? (
            <PromotionsPage
              promotions={data!.promotions ?? []}
              vouchers={data!.vouchers}
              onNavigate={ctx.onNavigate}
              onUseVoucher={(code) => {
                setVoucher(code);
                openCart();
              }}
            />
          ) : view.page === 'branches' ? (
            <BranchesPage branches={data!.branches ?? []} />
          ) : view.page === 'about' ? (
            <AboutPage name={merchant.name} profile={data!.profile ?? {}}>
              {branchItems.length > 0 && <MenuList items={branchItems} />}
            </AboutPage>
          ) : (
            <>
              {zaloDiagnostics}
              <AccountPage shopName={merchant.name} groups={accountGroups} contactOnly={contactOnly && !orderRefs.length} />
            </>
          )}
        </div>
      )}
      {!noNav && view.page !== 'cart' && config.features.miniChat && oaId && !chatInNavCenter(navigation, true) && (
        <ChatBubble onClick={openChat} />
      )}
      {!noNav && (
        <BottomNav navigation={navigation} current={view.page as SystemPage} badges={{ cart: count }} onSelect={(p) => setNav(tab(p))} onChat={navChat ? openChat : undefined} />
      )}
      {toast && (
        <div className="rt-toast" role="status">
          <span>{toast.message}</span>
          {toast.cart && (
            <button type="button" onClick={openCart}>
              {CART_COPY.viewCart}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
