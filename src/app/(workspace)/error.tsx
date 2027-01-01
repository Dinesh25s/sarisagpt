"use client";
export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <section className="center" role="alert">
      <h2>Couldn’t load this page</h2>
      <p>Check your connection and try again.</p>
      <button className="primary" onClick={reset}>
        Retry
      </button>
    </section>
  );
}
