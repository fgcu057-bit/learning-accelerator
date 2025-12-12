import React from 'react';
import { NavLink } from 'react-router-dom';

const navItems = [
  { to: '/today', label: 'Today' },
  { to: '/session', label: 'Session' },
  { to: '/review', label: 'Review' },
  { to: '/map', label: 'Map' },
  { to: '/insights', label: 'Insights' },
  { to: '/settings', label: 'Settings' },
];

export const SidebarLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">Learning Accelerator</div>
        <nav>
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
};
