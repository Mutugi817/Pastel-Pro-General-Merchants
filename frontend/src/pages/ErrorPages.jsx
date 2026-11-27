import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CircleAlert, House, RefreshCw } from 'lucide-react';

/** Consistent, branded fallback for missing pages and failed application requests. */
export function ErrorPage({
  status = 404,
  title,
  message,
  showRetry = false
}) {
  const notFound = Number(status) === 404;
  const heading = title || (notFound ? 'This page has moved or does not exist.' : 'Something went wrong.');
  const description = message || (notFound
    ? 'The address may be incorrect, the link may have expired, or the page may have been moved.'
    : 'The application could not complete that request. You can try again or return to the catalog.');

  return (
    <main className="error-page" role="main">
      <section className="error-page-card" aria-labelledby="error-title">
        <div className="error-page-brand">
          <span className="error-page-brand-mark"><House size={22}/></span>
          <span>Pastel Pro Merchants</span>
        </div>
        <div className="error-page-art" aria-hidden="true">
          <span className="error-page-art-orbit orbit-one"/>
          <span className="error-page-art-orbit orbit-two"/>
          <CircleAlert size={42} strokeWidth={1.4}/>
        </div>
        <p className="error-page-kicker">{notFound ? 'PAGE NOT FOUND' : 'REQUEST UNAVAILABLE'}</p>
        <p className="error-page-code">{status}</p>
        <h1 id="error-title">{heading}</h1>
        <p className="error-page-message">{description}</p>
        <div className="error-page-actions">
          <Link className="button button-primary" to="/"><House size={17}/> Back to homepage</Link>
          {showRetry
            ? <button className="button button-outline" type="button" onClick={() => window.location.reload()}><RefreshCw size={16}/> Try again</button>
            : <button className="button button-outline" type="button" onClick={() => window.history.length > 1 ? window.history.back() : window.location.assign('/')}><ArrowLeft size={16}/> Go back</button>}
        </div>
        <p className="error-page-footnote">Need help? Contact the Pastel Pro Merchants team.</p>
      </section>
    </main>
  );
}

/** Captures render-time React errors and provides a recovery action instead of a blank screen. */
export class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // Keep a concise diagnostic in the browser console for local debugging.
    console.error('[Pastel Pro] UI rendering error:', error, info?.componentStack || '');
  }

  render() {
    if (this.state.hasError) {
      return <ErrorPage status={500} title="We hit an unexpected problem." message="The page could not be displayed correctly. Reload to try again, or return to the catalog." showRetry/>;
    }
    return this.props.children;
  }
}
