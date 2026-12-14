import ExternalLink from "@/app/(common)/external-link";

interface SocialLink {
  "aria-label": string;
  href: string;
  icon: "github" | "linkedin" | "x" | "email";
  label: string;
}

export const SOCIAL_LINKS: SocialLink[] = [
  {
    href: "https://github.com/Howard86/",
    "aria-label": "Follow on GitHub",
    icon: "github",
    label: "GitHub",
  },
  {
    href: "https://www.linkedin.com/in/howard-tai-4b52b086/",
    "aria-label": "Follow on LinkedIn",
    icon: "linkedin",
    label: "LinkedIn",
  },
  {
    href: "https://twitter.com/howard86_",
    "aria-label": "Follow on Twitter",
    icon: "x",
    label: "X",
  },
  {
    href: "mailto:howard@howardism.dev",
    "aria-label": "Contact Howard via email",
    icon: "email",
    label: "Email",
  },
];

export function SocialIcon({
  className,
  icon,
}: {
  className: string;
  icon: SocialLink["icon"];
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      focusable="false"
      height={24}
      viewBox="0 0 24 24"
      width={24}
    >
      <use href={`/assets/social.svg#${icon}`} />
    </svg>
  );
}

export default function SocialLinks() {
  return (
    <ul className="mt-6 flex gap-2">
      {SOCIAL_LINKS.map((link) => (
        <li className="group" key={link.href}>
          <ExternalLink
            aria-label={link["aria-label"]}
            className="hover:bg-muted inline-flex size-8 items-center justify-center rounded-full transition-colors"
            href={link.href}
          >
            <SocialIcon
              className="group-hover:text-secondary size-6 text-current transition-colors"
              icon={link.icon}
            />
          </ExternalLink>
        </li>
      ))}
    </ul>
  );
}
