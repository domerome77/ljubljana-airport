import { render, screen } from '@testing-library/react';
import App from '../src/App';

test('renders the landing heading', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: /Your airport transfer/i })).toBeInTheDocument();
});
