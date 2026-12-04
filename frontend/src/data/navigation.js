import {
  History,
  LayoutDashboard,
  Mic,
  TrendingUp,
} from 'lucide-react';

export const PRIMARY_NAV_ITEMS = [
  {
    label: 'Dashboard',
    to: '/',
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: 'Practice Interview',
    to: '/practice',
    icon: Mic,
  },
  {
    label: 'Interview History',
    to: '/history',
    icon: History,
  },
  {
    label: 'Performance',
    to: '/performance',
    icon: TrendingUp,
  },
];
