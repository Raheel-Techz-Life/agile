import { Link } from 'react-router-dom';
import { Card } from '../components/ui';
export default function NotFound() {
  return (<Card className="mx-auto max-w-md text-center"><p className="eyebrow text-lacquer">Lot 404</p><h1 className="mt-2 text-4xl font-light">Not in the <em>catalogue</em></h1>
    <p className="mt-2 text-sm text-slate-600">That page doesn't exist or has moved.</p>
    <Link to="/auctions" className="mt-6 inline-block rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-slate-800">Back to the catalogue</Link></Card>);
}
