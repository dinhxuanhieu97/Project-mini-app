const ts = {
  jsx: 'react-jsx',
  module: 'commonjs',
  moduleResolution: 'node',
  isolatedModules: false,
  resolveJsonModule: true,
  esModuleInterop: true,
  types: ['node', 'jest'],
};
// Chạy như máy ở múi giờ khác Việt Nam: chỗ nào quên đặt giờ Việt Nam thì test đỏ (S377). Phải đặt ở đây, đổi trong file test không có tác dụng.
process.env.TZ = 'Asia/Shanghai';

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/lib/**/*.spec.ts', '<rootDir>/features/**/*.spec.ts', '<rootDir>/components/**/*.spec.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: ts }],
    // use-intl và gói nó dùng chỉ phát hành dạng ESM; Jest ở đây chạy CommonJS nên phải chuyển.
    'node_modules/.+\\.js$': ['ts-jest', { tsconfig: { ...ts, allowJs: true, isolatedModules: true }, diagnostics: false }],
  },
  transformIgnorePatterns: [
    '/node_modules/(?!\\.pnpm/)(?!use-intl/|intl-messageformat/|@formatjs/|@eloqnt/|@schummar/)',
    '/node_modules/\\.pnpm/(?!use-intl@|intl-messageformat@|@formatjs|@eloqnt|@schummar)',
  ],
};
