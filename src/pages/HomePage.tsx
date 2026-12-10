import React from 'react';
import { Link } from 'react-router-dom';
import { Led3D } from '../simulators/ic-trainer';
import '../styles/home.css';

interface LabInstrument {
  id: string;
  title: string;
  route: string;
}

const INSTRUMENTS: LabInstrument[] = [
  {
    id: 'ic-trainer',
    title: 'DIGITAL IC TRAINER',
    route: '/ic-trainer',
  },
  {
    id: 'analog-trainer',
    title: 'ANALOG ELECTRONICS TRAINER',
    route: '/analog-trainer',
  },
];

export const HomePage: React.FC = () => {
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
          {INSTRUMENTS.map((inst) => (
            <Link key={inst.id} to={inst.route} className="lab-instrument-row">
              <div className="inst-left">
                <Led3D state="green" size={18} />
                <span className="inst-name">{inst.title}</span>
              </div>
              <span className="hw-launch-btn">LAUNCH →</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};

export default HomePage;
