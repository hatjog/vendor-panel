// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import { NoMatch } from '../no-match';

afterEach(cleanup);

it('marks NoMatch independently of the current translation', () => {
  render(<MemoryRouter><NoMatch /></MemoryRouter>);
  expect(screen.getByTestId('route-no-match').textContent).toContain('errorBoundary.noMatchMessage');
});
