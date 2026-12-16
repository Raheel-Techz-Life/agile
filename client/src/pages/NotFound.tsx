import { Link } from 'react-router-dom';
import { Card } from '../components/ui';
export default function NotFound() {
  return (<Card className="mx-auto max-w-md text-center"><p className="text-sm font-semibold text-slate-500">404</p><h1 className="mt-1 text-xl font-bold">Page not found</h1>
    <p className="mt-2 text-sm text-slate-600">That page doesn't exist or has moved.</p>
    <Link to="/auctions" className="mt-4 inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Go to the marketplace</Link></Card>);
}
