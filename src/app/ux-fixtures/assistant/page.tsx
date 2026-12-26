import { AiPanel } from '../../../components/AiPanel';
// Sample page only: the assistant panel on its own. Nothing is sent without a session.
export default function Page() { return <main className="stack"><h1>Assistant</h1><AiPanel available role="owner" /></main>; }
