import {
  BookUser,
  FileSpreadsheet,
  Layers,
  Settings,
  Share2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  description: string;
  /** Drawn as a highlighted box at the bottom of the list, for every user. */
  box?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: '/classes',
    label: 'Manage classes & batches',
    icon: Layers,
    description: 'Organise students by class and batch',
  },
  {
    to: '/student-sheets',
    label: 'Student sheets',
    icon: FileSpreadsheet,
    description: 'Excel-like sheet of every student',
  },
  {
    to: '/class-fees',
    label: 'Change class fees',
    icon: Wallet,
    description: 'The fee every student of a class pays',
  },
  {
    to: '/tuition-profile',
    label: 'Tuition profile',
    icon: BookUser,
    description: 'Names, phones and payment details',
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    description: 'Preferences and account',
  },
  {
    to: '/share-stats',
    label: 'Share & stats',
    icon: Share2,
    description: 'Share install link and see visits',
    box: true,
  },
];
