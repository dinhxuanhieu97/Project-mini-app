import { channelOf } from './channel';

const ZALO = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 Zalo android/12345 ZaloTheme/light';
const CHROME = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';

describe('channelOf', () => {
  it.each([
    ['Mini App', ZALO, 'https://h5.zdn.vn', 'zalo'],
    ['Mini App trên iOS', ZALO, 'zbrowser://h5.zdn.vn', 'zalo'],
    ['không có Origin', ZALO, undefined, 'zalo'],
    ['Origin bị giấu', ZALO, 'null', 'zalo'],
    ['link web mở trong app Zalo', ZALO, 'https://app.example.vn', 'web'],
    ['tên miền giống Zalo', ZALO, 'https://h5.zdn.vn.example.com', 'web'],
    ['trình duyệt thường', CHROME, 'https://app.example.vn', 'web'],
    ['không có User-Agent', undefined, undefined, 'web'],
  ])('%s', (_, agent, origin, channel) => {
    expect(channelOf(agent, origin)).toBe(channel);
  });
});
