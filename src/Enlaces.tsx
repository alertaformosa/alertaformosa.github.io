import { Icono } from './paneles'

// En el celular van en la cabecera, debajo de la altura del río; en computadora, arriba del panel.
export const Enlaces = ({ clase }: { clase: 'en-cabecera' | 'en-panel' }) => <div className={`enlaces ${clase}`}>
  <a className="boton mascotas ancho grande" href="https://script.google.com/macros/s/AKfycbxjAy9g3okTYSVQR_GWjNGurp3uUAAoSHQaMqNDAfg8MUMlSVMw4jEwMWMWsdRLFvfg4w/exec" target="_blank" rel="noreferrer"><Icono n="heart-fill" /> Red de Ayuda para Mascotas</a>
  <a className="boton principal ancho grande" href="https://www.argentina.gob.ar/seguridad/pasosinternacionales" target="_blank" rel="noreferrer">
    <svg style={{ width: '1.2em', height: '1.2em', flex: 'none' }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2.5" /><path d="M12 7.5V21M8 11h8M4 14c0 4 3.5 7 8 7s8-3 8-7M2.5 15.5 4 14l1.5 1.5M18.5 15.5 20 14l1.5 1.5" /></svg> Estado de Pasos Fronterizos</a>
</div>
