import React, { useEffect, useState } from 'react';
import { Check, Copy, ShoppingBag, Users, X } from 'lucide-react';
import { api } from '../api';
import type { CartSummary, Diet, Dish, GroupCart, Restaurant } from '../types';

interface Props {
  initialCode?: string | null;
  onImported: (cart: CartSummary) => void;
  onClose: () => void;
}

export const GroupOrderModal: React.FC<Props> = ({ initialCode, onImported, onClose }) => {
  const [group, setGroup] = useState<GroupCart | null>(null);
  const [joinCode, setJoinCode] = useState(initialCode || '');
  const [friendName, setFriendName] = useState('Friend');
  const [friendDiet, setFriendDiet] = useState<Diet>('veg');
  const [friendAllergen, setFriendAllergen] = useState('');
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selectedRest, setSelectedRest] = useState('');
  const [menu, setMenu] = useState<Dish[]>([]);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api.searchRestaurants({ open_only: true, limit: 15 }).then((r) => setRestaurants(r.restaurants)).catch(() => {});
    if (initialCode) loadGroup(initialCode);
  }, [initialCode]);

  const loadGroup = async (code: string) => {
    setErr('');
    try {
      const res = await api.getGroup(code.trim().toUpperCase());
      setGroup(res.groupCart);
      if (res.groupCart.restaurant_id) {
        setSelectedRest(res.groupCart.restaurant_id);
        const m = await api.getMenu(res.groupCart.restaurant_id);
        setMenu(m.dishes);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Group not found');
    }
  };

  const handleCreate = async () => {
    setErr('');
    try {
      const res = await api.createGroup(selectedRest || undefined);
      setGroup(res.groupCart);
      if (res.groupCart.restaurant_id) {
        const m = await api.getMenu(res.groupCart.restaurant_id);
        setMenu(m.dishes);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not create group');
    }
  };

  const handlePickRest = async (id: string) => {
    setSelectedRest(id);
    if (!id) return;
    const m = await api.getMenu(id);
    setMenu(m.dishes);
  };

  const handleAddDish = async (dishId: string) => {
    if (!group) return;
    setErr('');
    setMsg('');
    try {
      const res = await api.addGroupItem(group.code, {
        name: friendName,
        diet: friendDiet,
        allergens: friendAllergen ? friendAllergen.split(',').map((s) => s.trim()).filter(Boolean) : [],
        dish_id: dishId,
        quantity: 1,
      });
      setGroup(res.groupCart);
      setMsg('Added safely to group cart!');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Blocked by guardrail');
    }
  };

  const handleImport = async () => {
    if (!group) return;
    setErr('');
    try {
      const res = await api.importGroup(group.code);
      onImported(res.cart);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not import');
    }
  };

  const shareLink = group ? `${window.location.origin}/?group=${group.code}` : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-100 p-6 max-h-[90vh] overflow-y-auto">
        <button onClick={onClose} className="absolute right-4 top-4 text-slate-400 hover:text-slate-700">
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Group Orders (Bonus)</h2>
            <p className="text-xs text-slate-500">Share a link — friends add items with their own diet & allergen safety checks!</p>
          </div>
        </div>

        {err && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{err}</div>}
        {msg && <div className="mb-3 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700">{msg}</div>}

        {!group ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-800">Start a new Group Order</h3>
              <select
                value={selectedRest}
                onChange={(e) => handlePickRest(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Choose a restaurant (or lock on first item)</option>
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>{r.name} · {r.cuisine} ({r.city})</option>
                ))}
              </select>
              <button
                onClick={handleCreate}
                className="w-full rounded-xl bg-violet-600 text-white py-2 text-sm font-bold hover:bg-violet-700 transition"
              >
                Create Shareable Group Link
              </button>
            </div>

            <div className="flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Or enter group code (e.g. TWG-AB12)"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <button
                onClick={() => loadGroup(joinCode)}
                className="px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
              >
                Join
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-violet-50 border border-violet-200 p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-violet-800">Code: {group.code} · {group.restaurant_name || 'Pick a restaurant below'}</div>
                <div className="text-[11px] text-violet-600 truncate max-w-sm">{shareLink}</div>
              </div>
              <button
                onClick={() => { navigator.clipboard.writeText(shareLink); setCopied(true); setTimeout(() => setCopied(false), 1800); }}
                className="inline-flex items-center gap-1 rounded-lg bg-white border border-violet-200 px-3 py-1.5 text-xs font-semibold text-violet-700"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied Link!' : 'Copy Link'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input value={friendName} onChange={(e) => setFriendName(e.target.value)} placeholder="Your name" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" />
              <select value={friendDiet} onChange={(e) => setFriendDiet(e.target.value as Diet)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                <option value="veg">Veg</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-veg</option>
              </select>
              <input value={friendAllergen} onChange={(e) => setFriendAllergen(e.target.value)} placeholder="Allergies (e.g. peanut)" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" />
            </div>

            {!group.restaurant_id && (
              <select
                value={selectedRest}
                onChange={(e) => handlePickRest(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="">Select restaurant to view dishes...</option>
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>{r.name} · {r.cuisine}</option>
                ))}
              </select>
            )}

            {menu.length > 0 && (
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {menu.slice(0, 12).map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-slate-800">{d.name}</span>
                      <span className="ml-2 text-slate-500">₹{d.price} · {d.veg_type}</span>
                    </div>
                    <button
                      onClick={() => handleAddDish(d.id)}
                      className="rounded-lg bg-twiggy-500 text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-twiggy-600"
                    >
                      + Add as {friendName}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-xs font-bold text-slate-700 mb-2">
                Group Cart ({group.items.length} line(s) · {group.members.length} member(s))
              </div>
              {group.items.length === 0 ? (
                <p className="text-xs text-slate-400">No items added yet.</p>
              ) : (
                <div className="space-y-1 text-xs">
                  {group.items.map((item, i) => (
                    <div key={i} className="flex justify-between">
                      <span>{item.quantity}× {item.name} <span className="text-violet-600">({item.added_by})</span></span>
                      <span className="font-semibold">₹{item.line_total}</span>
                    </div>
                  ))}
                  <div className="pt-2 mt-2 border-t border-slate-100 flex justify-between font-bold text-slate-900">
                    <span>Subtotal</span>
                    <span>₹{group.items.reduce((s, i) => s + i.line_total, 0)}</span>
                  </div>
                </div>
              )}
            </div>

            {group.items.length > 0 && group.status === 'OPEN' && (
              <button
                onClick={handleImport}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-twiggy-500 to-orange-600 text-white py-2.5 text-sm font-bold"
              >
                <ShoppingBag className="w-4 h-4" />
                Import Group Cart to Host Checkout
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
