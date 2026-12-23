import { Prism } from 'prism-react-renderer';

if (typeof global !== 'undefined') {
  global.Prism = Prism;
} else if (typeof window !== 'undefined') {
  window.Prism = Prism;
}

export default Prism;
