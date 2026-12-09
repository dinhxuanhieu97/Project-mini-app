# Backend System - Quy tắc API và Database

> Đối chiếu với mã ngày 07/12/2026 (S96). Mục “Chưa có” là mục tiêu, không phải mô tả mã hiện tại.

## Kiến trúc tổng quan

```
Client (Portal/Runtime) 
    ↓
Next.js BFF (Portal only - forwards với token refresh)
    ↓
NestJS API (saas-api)
    ↓
PostgreSQL (RLS enabled, role saas_app NOBYPASSRLS)
```

## Database

### Quy tắc migration

1. **Naming**: `saas-api/src/db/migrations/XXX_description.sql` (ví dụ: `003_cms.sql`), số tiếp theo sau số lớn nhất hiện có. Chạy bằng `pnpm --filter api migrate` (local: `pnpm db:setup`).
2. **Nội dung migration phải có**:
   - CREATE TABLE với constraints đầy đủ
   - CREATE INDEX cho các cột hay query
   - Foreign key với ON DELETE behavior rõ ràng
   - RLS policy: `ENABLE ROW LEVEL SECURITY` + `CREATE POLICY merchant_isolation`
   - GRANT quyền cho role `saas_app`

3. **RLS (Row Level Security)**:
   ```sql
   ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;
   CREATE POLICY merchant_isolation ON table_name
     USING (merchant_id = current_merchant_id())
     WITH CHECK (merchant_id = current_merchant_id());
   ```

4. **Role ứng dụng**: 
   - `saas_app` KHÔNG có SUPERUSER, KHÔNG có BYPASSRLS
   - Chỉ có quyền SELECT/INSERT/UPDATE/DELETE theo policy
   - Migration chạy bởi role admin riêng

### Schema conventions

- UUID primary keys sinh ở application bằng `v7` của gói `uuid` (`import { v7 as uuidv7 } from 'uuid'`), cột `uuid PRIMARY KEY` không có default
- `merchant_id uuid NOT NULL REFERENCES merchants(id) ON DELETE CASCADE`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()` (nếu cần)
- JSON data validate bằng Zod ở application layer

### FK constraints

- Luôn dùng ON DELETE CASCADE cho merchant-owned data
- Dùng UNIQUE constraint kép `(id, merchant_id)` cho bảng được reference từ nhiều nơi

## API Structure

### Module organization

```
saas-api/src/
  <feature>/                  # auth, content, orders, payments, bookings, profile, templates, ...
    <feature>.module.ts       # NestJS module (một số feature đăng ký thẳng trong app.module.ts)
    <feature>.controller.ts   # HTTP endpoints: guard/vai trò, kiểm tham số, gọi service. KHÔNG dùng DbService
    <feature>.service.ts      # Business logic, validate Zod, mọi truy vấn DB (test chặn: common/controller-layering.spec.ts)
    <thing>.spec.ts           # Unit test, cạnh file nguồn
  common/                     # errors.ts, rate-limits.ts, ip-limiter.ts, zod-vi.ts
  db/                         # db.service.ts (withMerchant), migrations/
saas-api/test/
  <feature>.int-spec.ts       # Integration test (Supertest + DB test)
  helpers.ts                  # createTestApp, resetDb, registerShop, addMember
```

### Controller conventions

```typescript
@Controller('v1/manage')           // Manage API: auth required
@UseGuards(AuthGuard)
@MerchantRoles('OWNER', 'ADMIN')  // Role check
export class FeatureController {
  
  @Get('resource')                // List
  @Get('resource/:id')            // Get one
  @Post('resource')               // Create
  @HttpCode(201)
  
  @Put('resource/:id')            // Update
  @Delete('resource/:id')         // Delete
  @HttpCode(204)
  
  @BuilderWrite()                 // Chặn khi hết hạn gói
}
```

### Public API

```typescript
@Controller('v1/public')
export class PublicController {
  @Get('resource')
  list(@Query('merchantId') merchantId: unknown) {
    return this.service.publicList(assertUuid(merchantId, 'merchantId'));
  }
}
```

### Error handling

```typescript
import { ApiError, assertUuid, badRequest, notFound } from '../common/errors';

// Helper có sẵn: badRequest(message, issues?), notFound(message?), assertUuid(value, name)
throw badRequest('Thông tin không hợp lệ', issues);
throw notFound('Không tìm thấy ảnh');
// Mã lỗi khác: tạo ApiError với HttpStatus + mã viết hoa
throw new ApiError(HttpStatus.CONFLICT, 'MEDIA_IN_USE', 'Ảnh đang được dùng...');
throw new ApiError(HttpStatus.PAYLOAD_TOO_LARGE, 'FILE_TOO_LARGE', 'Ảnh quá lớn');
```

Errors trả về dạng:
```json
{
  "code": "ERROR_CODE",
  "message": "Human readable message in Vietnamese",
  "issues": [{ "path": ["field", 0, "subfield"], "message": "..." }]  // optional
}
```

### Service conventions

```typescript
@Injectable()
export class FeatureService {
  constructor(
    private readonly db: DbService,
    private readonly entitlements: EntitlementsService,
  ) {}
  
  async create(merchantId: string, input: unknown) {
    // 1. Validate input
    const data = SomeSchema.parse(input);
    
    // 2. Use transaction
    return this.db.withMerchant(merchantId, async (c) => {
      // 3. Lock row if needed
      await c.query('SELECT 1 FROM merchants WHERE id = $1 FOR UPDATE', [merchantId]);
      
      // 4. Check quota
      await this.entitlements.assertRoom(c, 'some_resource', 1);
      
      // 5. Insert
      const r = await c.query(
        'INSERT INTO table (id, merchant_id, ...) VALUES ($1, $2, ...) RETURNING *',
        [uuidv7(), merchantId, ...]
      );
      return r.rows[0];
    });
  }
}
```

### Testing

Chi tiết ở `test_rules.md`.

**Unit tests** (`src/**/*.spec.ts`):
- Mock dependencies
- Test business logic thuần
- Không hit DB

**Integration tests** (`test/*.int-spec.ts`):
- Dùng DB test (`saas_miniapp_test`, biến `TEST_DATABASE_URL`)
- Gọi API thật qua Supertest (`createTestApp()`), `resetDb` trong `beforeEach`; xem mẫu `test/media-manage.int-spec.ts`, `test/tenant-isolation.int-spec.ts`
- Test RLS: tạo data ở merchantA, query từ merchantB phải fail
- Test constraints: foreign key, unique, check

```typescript
describe('FeatureService', () => {
  let service: FeatureService;
  let db: DbService;
  
  beforeEach(async () => {
    // Create test module
    // Clear test data
  });
  
  it('should respect RLS', async () => {
    // Create resource in merchantA
    const resA = await service.create(MERCHANT_A, {...});
    
    // Try to access from merchantB
    await expect(service.get(MERCHANT_B, resA.id)).rejects.toThrow();
  });
});
```

## Authentication & Authorization

### Auth flow

1. User login → API trả `{ accessToken, refreshToken, expiresIn }`
2. Portal lưu vào HttpOnly cookie, client không thấy
3. Mọi request đi qua BFF (`/api/proxy/*`)
4. BFF forward kèm token, tự refresh nếu 401

### Guards

```typescript
// Yêu cầu đăng nhập
@UseGuards(AuthGuard)

// Yêu cầu role cụ thể
@MerchantRoles('OWNER', 'ADMIN')  // STAFF bị từ chối

// Chặn khi hết hạn gói
@BuilderWrite()

// Chặn khi chưa xác minh email
@VerifiedEmail()
```

### Context

```typescript
@Auth() a: AuthContext
// a.userId: string
// a.merchantId: string | null  (null nếu chưa chọn shop)
// a.role: 'OWNER' | 'ADMIN' | 'STAFF'
```

## Rate Limiting

Không có decorator. Hai cách đang dùng:

```typescript
// 1. Middleware giới hạn chung cho API công khai: publicRateLimit(limits) trong common/rate-limits.ts
// 2. Lớp IpLimiter (common/ip-limiter.ts) tạo trong service, gọi khi xử lý request:
this.limiter = new IpLimiter(perIp, windowSeconds, tooMany);
```

Bộ đếm nằm trong RAM của tiến trình: chạy nhiều bản API cần chuyển sang Redis trước (S24, S86).
Giá trị mặc định ở `DEFAULT_RATE_LIMITS` (`saas-api/src/common/rate-limits.ts`); chỉ đổi được qua tùy chọn `limits` của `AppModule` (dùng trong test), **không** có biến môi trường.

Defaults:
- Public API (`v1/public/*` trừ webhook): 1200/min/IP (nâng từ 600, S88)
- Login: 30/15min/IP, 5 fail/15min per IP+email
- Register: 5/hour/IP
- Thư tài khoản: 10/hour/IP, 3/hour/email; thử mã: 30/hour/IP

## Media/File Upload

Hiện tại: lưu trên đĩa máy API (`MEDIA_DIR`, mặc định `saas-api/.data/media/{merchantId}/{mediaId}`). Liệt kê/xóa/dọn ảnh: `GET/DELETE /v1/manage/media`, `POST /v1/manage/media/cleanup`; ảnh đang dùng không xóa được (409 `MEDIA_IN_USE`, S94).

```typescript
@Post('media')
@BuilderWrite()
@MerchantRoles('OWNER', 'ADMIN')
upload(@Auth() a: AuthContext, @Body() body: unknown) {
  return this.media.upload(a.merchantId!, body);
}
```

Body là Buffer thô, không qua Multer. API tự detect type từ magic bytes.

## Logging & Monitoring

- Đang có: log lỗi của NestJS ra stdout; không log mật khẩu, token, số tài khoản.
- **Chưa có** (mục tiêu trước Production): log mỗi request kèm `merchantId` và `requestId`; cảnh báo khi có lỗi 5xx.

## Performance

- Query có pagination default (limit 100)
- Index trên cột hay query: `merchant_id`, foreign keys
- N+1 query: dùng JOIN hoặc batch query
- Cache: **chưa có**. Dự kiến Redis cho `miniapp-launch` (khóa `merchant:{merchantId}:release`) khi cần chạy nhiều bản.

## Security Checklist

- [ ] RLS enabled cho bảng mới
- [ ] GRANT đúng quyền cho `saas_app`
- [ ] Input validation bằng Zod
- [ ] SQL injection: dùng parameterized query ($1, $2...)
- [ ] File upload: check magic bytes, giới hạn size
- [ ] Rate limiting cho endpoint công khai
- [ ] Sensitive operations: yêu cầu xác nhận mật khẩu
