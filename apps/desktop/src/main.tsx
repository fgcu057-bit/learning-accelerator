import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './styles.css';
import { SidebarLayout } from './components/SidebarLayout';
import { TodayScreen } from './screens/TodayScreen';
import { SessionScreen } from './screens/SessionScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { MapScreen } from './screens/MapScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { SettingsScreen } from './screens/SettingsScreen';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <SidebarLayout>
        <Routes>
          <Route path="/today" element={<TodayScreen />} />
          <Route path="/session" element={<SessionScreen />} />
          <Route path="/review" element={<ReviewScreen />} />
          <Route path="/map" element={<MapScreen />} />
          <Route path="/insights" element={<InsightsScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>
      </SidebarLayout>
    </BrowserRouter>
  </React.StrictMode>
);
