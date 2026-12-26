'use client';
import Link from 'next/link';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';
import { SaveViewMenu, type PresetView, type SavedViewItem } from './SavedViewsBar';

/** The name of the view you are in, which opens the list of views. Next to it, a button that saves the filters in use as a new view. */
export function ViewPicker({ module, presets, customViews, currentQuery, currentUserId, manager }: { module: 'leads' | 'contacts'; presets: PresetView[]; customViews: SavedViewItem[]; currentQuery: string; currentUserId: string; manager: boolean }) {
  const saved = currentQuery ? customViews.find(v => v.query_string === currentQuery) : undefined;
  const preset = saved ? undefined : presets.find(p => p.active), name = saved?.name ?? preset?.label ?? `Filtered ${module}`;
  const mine = customViews.filter(v => v.created_by === currentUserId), shared = customViews.filter(v => v.created_by !== currentUserId);
  const list = (title: string, views: SavedViewItem[]) => views.length > 0 && <><span className="zl-vt">{title}</span>
    {views.map(v => <Link key={v.id} href={`/work/${module}${v.query_string ? `?${v.query_string}` : ''}`} aria-current={v === saved ? 'page' : undefined}>{v.name}</Link>)}</>;
  return <div className="zl-views">
    <Menu align="left" label={`${name}, change view`} buttonClass="zl-pick" summary={<><span>{name}</span><Icon name="down" size={16} /></>}>
      <span className="zl-vt">Ready-made views</span>
      {presets.map(p => <Link key={p.label} href={p.href} aria-current={p === preset ? 'page' : undefined}>{p.label}</Link>)}
      {list('My views', mine)}{list('Shared views', shared)}
    </Menu>
    <SaveViewMenu module={module} customViews={customViews} currentQuery={currentQuery} currentUserId={currentUserId} manager={manager} />
  </div>;
}
