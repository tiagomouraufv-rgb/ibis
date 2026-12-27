import { NavLink, Route, Routes, Navigate } from 'react-router-dom';
import Painel from './pages/Painel';
import Concursos from './pages/Concursos';
import ConcursoView from './pages/ConcursoView';
import Biblioteca from './pages/Biblioteca';
import Tarefas from './pages/Tarefas';
import Projetos from './pages/Projetos';
import Memorial from './pages/Memorial';
import Certificados from './pages/Certificados';
import Config from './pages/Config';

const NAV: [string, string][] = [
  ['/', 'Painel'], ['/concursos', 'Concursos'], ['/biblioteca', 'Biblioteca'],
  ['/tarefas', 'Tarefas e calendário'], ['/projetos', 'Projetos'], ['/memorial', 'Memorial'], ['/certificados', 'Certificados'], ['/config', 'Configurações'],
];

export default function App() {
  return (
    <div className="app">
      <nav className="side">
        <div className="brand">🎓 Docente Federal</div>
        {NAV.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>
        ))}
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Painel />} />
          <Route path="/concursos" element={<Concursos />} />
          <Route path="/concursos/:id/*" element={<ConcursoView />} />
          <Route path="/biblioteca" element={<Biblioteca />} />
          <Route path="/tarefas" element={<Tarefas />} />
          <Route path="/projetos" element={<Projetos />} />
          <Route path="/memorial" element={<Memorial />} />
          <Route path="/certificados" element={<Certificados />} />
          <Route path="/config" element={<Config />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
