import { parseAmount, type WalletView } from './wallet';

interface Request {
  amount?: number;
  manual: boolean;
}

interface State {
  input: string;
  request: Request;
  status: 'pending' | 'ready' | 'failed';
  data?: WalletView;
  error?: unknown;
}

type Action =
  | { type: 'edit'; input: string }
  | { type: 'recheck' }
  | { type: 'success'; request: Request; data: WalletView }
  | { type: 'failure'; request: Request; error: unknown };

export function initialWallet(input: string): State {
  const amount = parseAmount(input);
  return { input, request: { amount: amount || undefined, manual: false }, status: 'pending' };
}

// Mỗi lượt có tham chiếu riêng, kể cả khi nhập A → B → A hoặc kiểm tra lại cùng số tiền.
export function walletLoad(state: State, action: Action): State {
  switch (action.type) {
    case 'edit': {
      const next = initialWallet(action.input);
      return next.request.amount === state.request.amount
        ? { ...state, input: action.input }
        : { ...next, data: state.data };
    }
    case 'recheck':
      return { ...state, request: { ...state.request, manual: true }, status: 'pending', error: undefined };
    case 'success':
    case 'failure':
      if (action.request !== state.request) return state;
      return action.type === 'success'
        ? { ...state, data: action.data, status: 'ready', error: undefined }
        : { ...state, status: 'failed', error: action.error };
  }
}

export function walletQr(state: State) {
  return state.request.amount && state.status === 'ready' ? state.data?.topup?.qrUrl : undefined;
}
