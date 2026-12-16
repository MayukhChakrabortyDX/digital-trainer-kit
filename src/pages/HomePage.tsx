import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Led3D } from '../simulators/ic-trainer/components/Led3D';
import '../styles/home.css';

interface LabInstrument {
  id: string;
  title: string;
  route: string;
  preload: () => Promise<unknown>;
}

const INSTRUMENTS: LabInstrument[] = [
  {
    id: 'ic-trainer',
    title: 'DIGITAL IC TRAINER',
    route: '/ic-trainer',
    preload: () => import('../simulators/ic-trainer'),
  },
  {
    id: 'analog-trainer',
    title: 'ANALOG ELECTRONICS TRAINER',
    route: '/analog-trainer',
    preload: () => import('../simulators/analog-trainer'),
  },
];

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const handleLaunch = async (
    e: React.MouseEvent<HTMLAnchorElement>,
    inst: LabInstrument
  ) => {
    e.preventDefault();
    if (loadingId) return;
    setLoadingId(inst.id);
    try {
      await inst.preload();
    } finally {
      navigate(inst.route);
    }
  };

  return (
    <div className="lab-home-bg">
      <div className="lab-console-chassis">
        <span className="chassis-screw tl" />
        <span className="chassis-screw tr" />
        <span className="chassis-screw bl" />
        <span className="chassis-screw br" />

        <header className="lab-home-header">
          <span className="lab-uni-name">
            University Institute of Technology
          </span>
          <span className="lab-main-title">VIRTUAL ELECTRONICS LAB</span>
        </header>

        <div className="lab-instrument-list">
          {INSTRUMENTS.map((inst) => {
            const isLoading = loadingId === inst.id;
            return (
              <Link
                key={inst.id}
                to={inst.route}
                className={`lab-instrument-row ${loadingId && !isLoading ? 'is-disabled' : ''}`}
                onClick={(e) => void handleLaunch(e, inst)}
              >
                <div className="inst-left">
                  <Led3D state={isLoading ? 'amber' : 'green'} size={18} />
                  <span className="inst-name">{inst.title}</span>
                </div>
                <span className={`hw-launch-btn ${isLoading ? 'loading' : ''}`}>
                  {isLoading ? (
                    <>
                      <span className="hw-btn-spinner" aria-hidden="true" />
                      LOADING
                    </>
                  ) : (
                    'LAUNCH →'
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default HomePage;
