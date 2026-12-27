export interface NavItem {
  href: string;
  label: string;
  variant?: 'primary' | 'organizer' | 'secondary';
  children?: NavItem[];
}

export const slovenianNavItems: NavItem[] = [
  { href: '/iskalnik-tekov/', label: 'Najdi tek', variant: 'primary' },
  { href: '/moji-teki/', label: 'Moji teki' },
  { href: '/za-organizatorje/', label: 'Za organizatorje', variant: 'organizer' },
  {
    href: '#vec',
    label: 'Več',
    variant: 'secondary',
    children: [
      { href: '/teki/koledar-2027/', label: 'Teki po temah' },
      { href: '/druzinam-prijazni-teki/', label: 'Družinam prijazni teki' },
      { href: '/skupinski-teki/', label: 'Skupinski teki' },
      { href: '/osebni-koledar/', label: 'Osebni koledar' }
    ]
  }
];

export const englishNavItems: NavItem[] = [
  { href: '/en/find-races/', label: 'Find races', variant: 'primary' },
  { href: '/en/my-races/', label: 'My races' },
  { href: '/en/for-organizers/', label: 'For organisers', variant: 'organizer' },
  {
    href: '#more',
    label: 'More',
    variant: 'secondary',
    children: [
      { href: '/en/running-races/calendar-2027/', label: 'Races by theme' },
      { href: '/en/family-friendly-races/', label: 'Family-friendly races' },
      { href: '/en/group-runs/', label: 'Group runs' },
      { href: '/en/personal-calendar/', label: 'Personal calendar' }
    ]
  }
];

export const getNavItems = (lang = 'sl') => (lang === 'en' ? englishNavItems : slovenianNavItems);
