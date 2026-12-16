import Link from "next/link";

const LINKS = [
  { key: "dashboard", href: "/student/dashboard", label: "Dashboard" },
  { key: "team", href: "/student/team", label: "Team" },
  { key: "faculty", href: "/student/faculty", label: "Faculty directory" },
  { key: "research-cells", href: "/student/research-cells", label: "Research cells" },
  { key: "proposals", href: "/student/proposals", label: "Proposals" },
  { key: "thesis", href: "/student/thesis", label: "Current thesis" },
  { key: "applications", href: "/student/applications", label: "My applications" },
  { key: "profile", href: "/student/profile", label: "Profile" },
] as const;

export function StudentNav({ current }: { current: (typeof LINKS)[number]["key"] }) {
  return (
    <nav aria-label="Student">
      <ul className="flex gap-1 overflow-x-auto">
        {LINKS.map((link) => {
          const active = link.key === current;
          return (
            <li key={link.key} className="shrink-0">
              {/* Private pages are fetched on click, never prefetched. */}
              <Link
                href={link.href}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={`block border-b-2 px-3 py-2.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${
                  active
                    ? "border-accent text-white"
                    : "border-transparent text-white/80 hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
