import { useEffect, useState } from 'react';
import { canStore, diagnosticText } from './zalo-diag';
import './zalo-diag.css';

export default function ZaloDiagnostics() {
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setText(diagnosticText(navigator.userAgent, window.location, canStore(() => window.localStorage)));
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Đã sao chép.');
    } catch {
      setMessage('Máy chưa cho sao chép. Nhấn giữ phần thông tin trên rồi chọn Sao chép.');
    }
  }

  return (
    <section className="blk-detail__block rt-diag">
      <h2 className="blk-detail__name">Thông tin bản thử Zalo</h2>
      <p>{text}</p>
      <button type="button" className="blk-button" disabled={!text} onClick={copy}>Sao chép</button>
      <div role="status">{message}</div>
    </section>
  );
}
