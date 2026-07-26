import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ClipboardList, Menu, Search, ShoppingCart, X } from "lucide-react";
import eatMealLogo from "@/assets/images/EatMeal.png";
import { useCart } from "@/hooks";
import { useGetProfileQuery, mockUserProfile } from "@/store/api";
import { useMockData } from "@/lib/config";

function initials(name: string | null | undefined) {
  if (!name) return "?";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function Navbar() {
  const navigate = useNavigate();
  const { totalItems } = useCart() ?? { totalItems: 0 };
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");

  const { data: apiProfile } = useGetProfileQuery(undefined, {
    skip: useMockData,
  });
  const profile = useMockData ? mockUserProfile() : apiProfile;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <header className="fixed top-0 inset-x-0 z-50 h-20 bg-background border-b border-ring/20">
      <div className="h-full max-w-screen-lg mx-auto px-4 flex items-center gap-3">
        <button
          type="button"
          aria-label="Menu"
          className="w-10 h-10 rounded-full flex items-center justify-center border border-ring/20 cursor-pointer flex-shrink-0"
          onClick={() => setMenuOpen(true)}
        >
          <Menu size={18} className="text-foreground/70" />
        </button>

        <Link to="/home" className="flex items-center flex-shrink-0">
          <img
            src={eatMealLogo}
            alt="EatMeal"
            className="h-12 sm:h-14 w-auto object-contain"
          />
        </Link>

        {/* Search: inline bar on larger screens, toggled overlay on small screens */}
        <form
          onSubmit={handleSearchSubmit}
          className="hidden md:flex flex-1 items-center gap-2 mx-4 px-3 h-10 rounded-full border border-ring/20 bg-foreground/[0.03]"
        >
          <Search size={18} className="text-foreground/40 flex-shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for meals or cooks"
            className="flex-1 bg-transparent outline-none text-sm text-foreground placeholder:text-foreground/40"
          />
        </form>

        <div className="flex-1 md:hidden" />

        <button
          type="button"
          aria-label="Search"
          className="md:hidden w-10 h-10 rounded-full flex items-center justify-center border border-ring/20 cursor-pointer flex-shrink-0"
          onClick={() => setSearchOpen(true)}
        >
          <Search size={18} className="text-foreground/60" />
        </button>

        <button
          type="button"
          aria-label="Cart"
          className="relative w-10 h-10 rounded-full flex items-center justify-center border border-ring/20 cursor-pointer flex-shrink-0"
          onClick={() => navigate("/cart")}
        >
          <ShoppingCart size={18} className="text-foreground/70" />
          {totalItems > 0 && (
            <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-primary text-white text-xs flex items-center justify-center font-bold">
              {totalItems}
            </span>
          )}
        </button>

        <button
          type="button"
          aria-label="Profile"
          className="w-9 h-9 rounded-full flex-shrink-0 overflow-hidden border border-ring/20 flex items-center justify-center bg-foreground/5 cursor-pointer"
          onClick={() => navigate("/profile")}
        >
          {profile?.profileImageUrl ? (
            <img
              src={profile.profileImageUrl}
              alt={profile.fullName ?? "Profile"}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-xs font-bold text-foreground/60">
              {initials(profile?.fullName)}
            </span>
          )}
        </button>
      </div>

      {/* Mobile search overlay */}
      {searchOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-background px-4 py-4">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 px-3 h-11 rounded-full border border-ring/20 bg-foreground/[0.03]">
              <Search size={18} className="text-foreground/40 flex-shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search for meals or cooks"
                className="flex-1 bg-transparent outline-none text-sm text-foreground placeholder:text-foreground/40"
              />
            </div>
            <button
              type="button"
              aria-label="Close search"
              className="w-10 h-10 rounded-full flex items-center justify-center border border-ring/20 cursor-pointer flex-shrink-0"
              onClick={() => setSearchOpen(false)}
            >
              <X size={18} className="text-foreground/60" />
            </button>
          </form>
        </div>
      )}

      {/* Side pane nav */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/50"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="bg-background w-full max-w-xs h-full flex flex-col shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-5 border-b border-ring/20">
              <span className="text-base font-bold text-foreground">Menu</span>
              <button
                type="button"
                aria-label="Close menu"
                className="w-9 h-9 rounded-full flex items-center justify-center border border-ring/20 cursor-pointer"
                onClick={() => setMenuOpen(false)}
              >
                <X size={18} className="text-foreground/60" />
              </button>
            </div>

            <nav className="flex flex-col py-2">
              <button
                type="button"
                className="flex items-center gap-3 px-5 py-3 text-sm font-medium text-foreground/80 hover:bg-foreground/5 cursor-pointer text-left"
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/orders");
                }}
              >
                <ClipboardList size={18} className="text-foreground/60" />
                Orders
              </button>
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
