import { useState } from "react";
import { config } from "../config";
import { eventNames, loadPolicyActivity } from "../services/policyActivity";

const labels = {
  PolicyPurchased: "Mua policy",
  PolicySettled: "Xét bồi thường",
  PayoutWithdrawn: "Rút bồi thường",
};

export function PolicyDashboard() {
  const [activity, setActivity] = useState<Awaited<ReturnType<typeof loadPolicyActivity>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      setActivity(await loadPolicyActivity());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đọc được event trên blockchain.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel policy-dashboard" aria-labelledby="dashboard-title">
      <div className="dashboard-header">
        <div>
          <h2 id="dashboard-title">Hoạt động blockchain</h2>
          <p className="muted small">{config.chainName} · chain {config.chainId}</p>
        </div>
        <button className="button button-secondary" disabled={loading} onClick={() => void refresh()}>
          {loading ? "Đang tải…" : "Tải hoạt động"}
        </button>
      </div>
      {error && <p role="alert">{error}{activity && " Số liệu bên dưới là lần đọc trước."}</p>}
      {activity && (
        <>
          <p className="muted small">Block {activity.from}–{activity.to}. Một giao dịch batch có thể xét nhiều policy.</p>
          <ul className="activity-counts">
            {eventNames.map((name) => (
              <li key={name}>
                <span>{labels[name]}</span>
                <meter aria-label={labels[name]} value={activity.counts[name]} max={Math.max(1, ...Object.values(activity.counts))} />
                <strong>{activity.counts[name]}</strong>
              </li>
            ))}
          </ul>
          {activity.recent.length === 0 ? <p>Chưa có event policy trong khoảng block này.</p> : (
            <div className="activity-table">
              <table>
                <caption>10 event mới nhất trong khoảng block</caption>
                <thead><tr><th>Hoạt động</th><th>Policy</th><th>Block</th><th>Giao dịch</th></tr></thead>
                <tbody>
                  {activity.recent.map((event) => (
                    <tr key={`${event.hash}:${event.index}`}>
                      <td>{labels[event.name]}</td><td>#{event.policyId}</td><td>{event.block}</td>
                      <td>{config.chainId === 11155111 ? (
                        <a href={`https://sepolia.etherscan.io/tx/${event.hash}`} target="_blank" rel="noreferrer">{event.hash}</a>
                      ) : <code>{event.hash}</code>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
