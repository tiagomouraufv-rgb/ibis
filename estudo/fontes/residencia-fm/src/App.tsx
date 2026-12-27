import { NavLink, Route, Routes, Navigate } from 'react-router-dom';
import Painel from './pages/Painel';
import Editais from './pages/Editais';
import EditalView from './pages/EditalView';
import Conteudo from './pages/Conteudo';
import Questoes from './pages/Questoes';
import Simulado from './pages/Simulado';
import Discursiva from './pages/Discursiva';
import Revisao from './pages/Revisao';
import Cartoes from './pages/Cartoes';
import Curriculo from './pages/Curriculo';
import Config from './pages/Config';
import { useDueCount } from './hooks';

export default function App() {
  const due = useDueCount();
  const nav: [string, string, number?][] = [
    ['/', 'Painel'], ['/editais', 'Editais'], ['/conteudo', 'Conteúdo'], ['/questoes', 'Questões e simulados'],
    ['/discursiva', 'Discursiva'], ['/revisao', 'Revisão', due], ['/cartoes', 'Meus cartões'],
    ['/curriculo', 'Currículo e entrevista'], ['/config', 'Configurações'],
  ];
  return (
    <div className="app">
      <nav className="side" aria-label="Menu principal">
        <div className="brand">Residência FM</div>
        <div className="sub">Física Médica · RT, RD e MN</div>
        {nav.map(([to, label, n]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
            <span>{label}</span>{n ? <span className="count" aria-label={`${n} para revisar`}>{n}</span> : null}
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Painel />} />
          <Route path="/editais" element={<Editais />} />
          <Route path="/editais/:id" element={<EditalView />} />
          <Route path="/conteudo" element={<Conteudo />} />
          <Route path="/questoes" element={<Questoes />} />
          <Route path="/simulado/:id" element={<Simulado />} />
          <Route path="/discursiva" element={<Discursiva />} />
          <Route path="/revisao" element={<Revisao />} />
          <Route path="/cartoes" element={<Cartoes />} />
          <Route path="/curriculo" element={<Curriculo />} />
          <Route path="/config" element={<Config />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
