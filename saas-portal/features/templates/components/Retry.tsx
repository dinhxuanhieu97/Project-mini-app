'use client';

export function LoadError({ message }: { message: string }) {
  return (
    <div className="alert alert--error" role="alert">
      {message}{' '}
      <button type="button" className="btn btn--link" onClick={() => window.location.reload()}>
        Thử lại
      </button>
    </div>
  );
}
