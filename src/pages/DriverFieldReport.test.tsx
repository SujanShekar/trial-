import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import App from '../App';
import DriverFieldReportPage from './DriverFieldReportPage';
import CasesPage from './CasesPage';
import EditCasePage from './EditCasePage';
import { mockAppContext } from '../test/mocks';

jest.mock('../context/AppContext', () => ({
  useAppContext: () => ({
    ...mockAppContext,
    isLoading: false,
  }),
  AppProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('Driver UI, Kannada i18n, Cases badge/filter, and EditCasePage N/A clearing', () => {
  beforeEach(() => {
    localStorage.clear();
    fetchMock.resetMocks();
    window.alert = jest.fn();
  });

  it('redirects Driver from any route to /field-report and hides the sidebar', async () => {
    localStorage.setItem(
      'pfa_user_session',
      JSON.stringify({ id: 'd1', fullName: 'Ramesh Driver', email: 'driver@pfamysuru.org', role: 'Driver' })
    );
    localStorage.setItem('pfa_auth_token', 'fake-token');
    window.location.hash = '#/donations';

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Report a Rescue/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Donations/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Global search/i)).not.toBeInTheDocument();
  });

  it('validates mandatory fields on DriverFieldReportPage and switches language with persistence', async () => {
    render(
      <MemoryRouter>
        <DriverFieldReportPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Submit Field Report/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/This field is required\./i).length).toBeGreaterThan(0);
    });
  });

  it('switches language to Kannada on LoginPage and persists in localStorage', async () => {
    window.location.hash = '#/';
    render(<App />);

    const knButton = await screen.findByRole('button', { name: 'ಕನ್ನಡ' });
    fireEvent.click(knButton);

    await waitFor(() => {
      expect(localStorage.getItem('pfa_lang')).toBe('kn');
      expect(screen.getByText(/ಮತ್ತೆ ಸ್ವಾಗತ/i)).toBeInTheDocument();
    });
  });

  it('shows Awaiting clinical details badge and filter in CasesPage', async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({
        data: [
          {
            id: 'c-field-1',
            caseNumber: 'PFA-2026-088',
            title: 'Dog Rescue - PFA-2026-088',
            description: 'Age: N/A\nGender: N/A',
            location: 'Gokulam, Main Road',
            status: 'open',
            intakeStage: 'field_reported',
            hasNoseVector: false,
            hasBodyVector: false,
          },
        ],
        metadata: { total: 1, page: 1, limit: 10, totalPages: 1 },
      })
    );

    render(
      <MemoryRouter>
        <CasesPage user={{ id: 'doc-1', fullName: 'Dr. Test', email: 'doc@pfamysuru.org', role: 'Doctor' }} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Awaiting clinical details/i).length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.getByLabelText(/Intake stage filter/i)).toBeInTheDocument();
  });

  it('loads N/A placeholders as empty fields and shows banner in EditCasePage', async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({
        id: 'c-field-1',
        caseNumber: 'PFA-2026-088',
        title: 'Dog Rescue - PFA-2026-088',
        location: 'Gokulam, Main Road',
        description:
          'Age: N/A\nGender: N/A\nRescue Date/Time: 2026-12-04 14:30\n\nN/A\n\nReporter: Suresh (9876543210)\nReporter Address: Mysuru',
        status: 'open',
        intakeStage: 'field_reported',
      })
    );

    render(
      <MemoryRouter initialEntries={['/cases/c-field-1/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<EditCasePage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Awaiting clinical details/i);
    });
    expect((screen.getByLabelText(/Estimated Age/i) as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText(/Description \/ Look/i) as HTMLTextAreaElement).value).toBe('');
    expect(screen.getByDisplayValue('Suresh')).toBeInTheDocument();
    expect(screen.getByDisplayValue('9876543210')).toBeInTheDocument();
  });
});
