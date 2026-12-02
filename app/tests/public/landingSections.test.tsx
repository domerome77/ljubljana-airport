import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Landing } from '../../src/public/Landing';
import { fakeApi, NOW } from './fakeApi';

const renderLanding = () => render(<Landing api={fakeApi()} now={() => NOW} />);

test('hero has the headline and the booking card', async () => {
  renderLanding();
  expect(screen.getByRole('heading', { level: 1, name: /Your airport transfer/ })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Find your ride' })).toBeInTheDocument();
  await screen.findByRole('button', { name: /^14:30/ });
});

test('why-section lists the four reasons', () => {
  renderLanding();
  const why = screen.getByRole('region', { name: 'Why passengers pick GoOpti' });
  for (const t of ['Door-to-door', 'Live seat availability', 'Easy to find your van', 'Shared or private']) {
    expect(within(why).getByRole('heading', { name: t })).toBeInTheDocument();
  }
});

test('choosing the private transfer card switches the search to Private', async () => {
  renderLanding();
  await screen.findByRole('button', { name: /^14:30/ });
  await userEvent.click(screen.getByRole('button', { name: /Book a private transfer/ }));
  expect(screen.getByRole('radio', { name: 'Private' })).toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: /Book a shared transfer/ }));
  expect(screen.getByRole('radio', { name: 'Shared' })).toBeChecked();
});

test('shared/private cards show live "from" prices', async () => {
  renderLanding();
  await screen.findByRole('button', { name: /^14:30/ });
  expect(screen.getByTestId('shared-from')).toHaveTextContent('from 12 € per seat');
  expect(screen.getByTestId('private-from')).toHaveTextContent('from 70 € per van');
});

test('FAQ has General / Pricing / Booking tabs', async () => {
  renderLanding();
  const tabs = screen.getByRole('tablist', { name: 'FAQ topics' });
  expect(within(tabs).getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Where do you drop me off?')).toBeInTheDocument();
  await userEvent.click(within(tabs).getByRole('tab', { name: 'Pricing' }));
  expect(screen.getByText('Is there a discount for groups?')).toBeInTheDocument();
  expect(screen.queryByText('Where do you drop me off?')).not.toBeInTheDocument();
});

test('footer names the operator and links to staff login', () => {
  renderLanding();
  const footer = screen.getByRole('contentinfo');
  expect(footer).toHaveTextContent('Markun Borut d.o.o.');
  expect(within(footer).getByRole('link', { name: 'Staff login' })).toHaveAttribute('href', '#/desk');
});
