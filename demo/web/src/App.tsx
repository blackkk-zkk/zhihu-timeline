import { useEffect } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBox, Footer, TopBar } from './components/ui';
import Home from './pages/Home';
import Topic from './pages/Topic';
import Generate from './pages/Generate';

// HashRouter：静态托管不用配置路由回退，评委打开任何链接都不会 404
export default function App() {
  return (
    <HashRouter>
      <ScrollOnPageChange />
      <TopBar />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/topic/:id" element={<Topic />} />
          <Route path="/generate/:id" element={<Generate />} />
          <Route path="*" element={<ErrorBox text="没有这个页面" />} />
        </Routes>
      </main>
      <Footer />
    </HashRouter>
  );
}

function ScrollOnPageChange() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}
