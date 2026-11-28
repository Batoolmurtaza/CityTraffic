import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getIncidentDetail } from '../api/dashboard';
import Header from '../components/header';
import IncidentDetail from '../components/map/IncidentDetail';
import { TEXT } from '../constants/dashboard';

function IncidentDetailPage() {
  const { code } = useParams();
  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    getIncidentDetail(code, { signal: controller.signal })
      .then(setIncident)
      .catch((requestError) => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
          setError(TEXT.loadError);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [code, retry]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      <Header />
      <main className="incident-detail-page">
        <Link className="back-link" to="/map">← Back to map</Link>
        {error ? (
          <div className="error-state" aria-live="polite">
            <span>{error}</span>
            <button type="button" onClick={() => {
              setLoading(true);
              setError('');
              setRetry((value) => value + 1);
            }}>{TEXT.retry}</button>
          </div>
        ) : (
          <IncidentDetail incident={incident} loading={loading} fullPage now={now} />
        )}
      </main>
    </>
  );
}

export default IncidentDetailPage;
