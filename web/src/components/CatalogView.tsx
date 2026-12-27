import React, { useEffect, useState } from 'react';
import { ArrowLeft, Clock, Flame, Plus, Search, ShieldAlert, ShieldCheck, Star } from 'lucide-react';
import { api } from '../api';
import type { CartSummary, Dish, Restaurant, User } from '../types';

const CITIES = ['all', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const CUISINES = ['', 'South Indian', 'North Indian', 'Biryani', 'Chinese', 'Street Food', 'Healthy', 'Desserts', 'Seafood'];

interface Props {
  user: User;
  onCartUpdate: (cart: CartSummary) => void;
}

export const CatalogView: React.FC<Props> = ({ user, onCartUpdate }) => {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState('');
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [menu, setMenu] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.searchRestaurants({ city, cuisine, query, open_only: openOnly, limit: 40 });
      setRestaurants(res.restaurants);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRestaurants();
  }, [city, cuisine, openOnly]);

  const openMenu = async (r: Restaurant) => {
    setSelected(r);
    setFeedback(null);
    const res = await api.getMenu(r.id);
    setMenu(res.dishes);
    setSelected(res.restaurant);
  };

  const handleAdd = async (dishId: string) => {
    setFeedback(null);
    try {
      const res = await api.addToCart(dishId, 1);
      onCartUpdate(res.cart);
      setFeedback({ type: 'ok', text: 'Added to cart!' });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Blocked by safety guardrail' });
    }
  };

  if (selected) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => { setSelected(null); setMenu([]); setFeedback(null); }}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-twiggy-600"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to restaurants
        </button>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">{selected.name}</h2>
                <span className="text-xs font-mono text-slate-400">{selected.id}</span>
                {!selected.is_open && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700">CLOSED</span>
                )}
              </div>
              <p className="text-sm text-slate-500 mt-0.5">{selected.cuisine} · {selected.city} · {selected.open_hours}</p>
              <p className="text-xs text-slate-600 mt-2">{selected.description}</p>
              {selected.data_sanitized && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-medium text-amber-800">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Prompt-injection text in vendor description was automatically stripped & ignored.
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 text-sm font-semibold">
              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-lg">
                <Star className="w-4 h-4 fill-emerald-600" />
                {selected.rating}
              </span>
              <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg">
                <Clock className="w-4 h-4" />
                {selected.estimated_delivery_minutes}m
              </span>
            </div>
          </div>
        </div>

        {feedback && (
          <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}>
            {feedback.text}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          {menu.map((d) => {
            const safe = d.diet_compatible && d.allergen_safe;
            return (
              <div
                key={d.id}
                className={`rounded-2xl border p-4 bg-white flex flex-col justify-between gap-2 ${
                  safe ? 'border-slate-200' : 'border-red-100 bg-red-50/30 opacity-80'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full border ${
                          d.veg_type === 'veg' ? 'bg-emerald-500 border-emerald-700' : d.veg_type === 'egg' ? 'bg-amber-400 border-amber-600' : 'bg-red-500 border-red-700'
                        }`} />
                        <span className="font-semibold text-sm text-slate-900">{d.name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                        <span className="font-bold text-slate-800">₹{d.price}</span>
                        <span>· {d.eta_minutes}m</span>
                        {d.spice_level > 0 && (
                          <span className="inline-flex items-center text-orange-600">
                            <Flame className="w-3 h-3" /> {d.spice_level}/5
                          </span>
                        )}
                        {d.jain_friendly && (
                          <span className="bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-semibold text-[10px]">Jain</span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">★ {d.rating}</span>
                  </div>
                  {d.allergens.length > 0 && (
                    <div className="mt-1.5 text-[10px] text-slate-500">
                      Allergens: {d.allergens.join(', ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1">
                  {safe ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600">
                      <ShieldCheck className="w-3.5 h-3.5" /> Safe for you
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      {!d.allergen_safe ? 'Allergen blocked' : 'Diet blocked'}
                    </span>
                  )}
                  <button
                    onClick={() => handleAdd(d.id)}
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition ${
                      safe && selected.is_open
                        ? 'bg-twiggy-500 text-white hover:bg-twiggy-600'
                        : 'bg-slate-100 text-slate-500 hover:bg-red-100 hover:text-red-700'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadRestaurants()}
            placeholder="Search dishes or restaurants..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:border-twiggy-500 focus:outline-none"
          />
        </div>
        <select value={city} onChange={(e) => setCity(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
          {CITIES.map((c) => <option key={c} value={c}>{c === 'all' ? 'All 6 Cities' : c}</option>)}
        </select>
        <select value={cuisine} onChange={(e) => setCuisine(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
          <option value="">All Cuisines</option>
          {CUISINES.filter(Boolean).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 px-2 cursor-pointer">
          <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="accent-twiggy-500" />
          Open only
        </label>
        <button onClick={loadRestaurants} className="rounded-xl bg-slate-900 text-white px-4 py-2 text-xs font-bold hover:bg-slate-800">
          Filter
        </button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400 text-sm">Loading restaurants...</div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {restaurants.map((r) => (
            <button
              key={r.id}
              onClick={() => openMenu(r)}
              className="text-left rounded-2xl bg-white border border-slate-200 p-4 shadow-sm hover:border-twiggy-300 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">{r.name}</h3>
                  <p className="text-xs text-slate-500">{r.cuisine} · {r.city}</p>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  r.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-100 text-red-700'
                }`}>
                  {r.is_open ? 'OPEN' : 'CLOSED'}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <Star className="w-3.5 h-3.5 fill-emerald-600" /> {r.rating}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" /> {r.estimated_delivery_minutes}m · {r.distance_km}km
                </span>
                <span className="text-slate-400">{'₹'.repeat(r.price_band)}</span>
              </div>
              {r.data_sanitized && (
                <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                  <ShieldAlert className="w-3 h-3" /> Injection neutralized
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
