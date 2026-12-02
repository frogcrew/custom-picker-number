import * as React from 'react';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataGridPremium, useGridApiRef, type GridColDef } from '@mui/x-data-grid-premium';
import {
  createComboNumberColumn,
  isValidComboValue,
  parseComboValue,
  toBackendValue,
  useComboNumberGridHandlers,
  type ComboNumberIcons,
  type ComboValue,
} from './comboNumberColumn';

class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as any).ResizeObserver = RO;

const cfg = { options: ['N/A', 'TBD', 'Unlimited'] };

function cell(rowId: number, field = 'hours') {
  return document.querySelector(`[data-id="${rowId}"] [data-field="${field}"]`) as HTMLElement;
}

// ---------------------------------------------------------------------------
// Test wrapper: a minimal grid with one stock number column and one combo column
// ---------------------------------------------------------------------------

type Row = { id: number; quantity: number | null; hours: ComboValue };

const rows: Row[] = [
  { id: 1, quantity: 3, hours: 120 },
  { id: 2, quantity: 1, hours: 'TBD' },
  { id: 3, quantity: null, hours: null },
  { id: 4, quantity: null, hours: '1200' }, // as the backend sends it
];

function TestGrid({ onRowCommit, icons }: { onRowCommit: (row: Row) => void; icons?: ComboNumberIcons }) {
  const apiRef = useGridApiRef();
  const { onCellKeyDown } = useComboNumberGridHandlers(apiRef);
  const columns = React.useMemo<GridColDef<Row>[]>(
    () => [
      { field: 'quantity', type: 'number', editable: true },
      createComboNumberColumn<Row>({ field: 'hours' }, { ...cfg, icons }),
    ],
    [icons],
  );
  return (
    <div style={{ height: 320, width: '100%' }}>
      <DataGridPremium
        apiRef={apiRef}
        rows={rows}
        columns={columns}
        onCellKeyDown={onCellKeyDown}
        processRowUpdate={(newRow: Row) => {
          onRowCommit(newRow);
          return newRow;
        }}
        disableVirtualization
      />
    </div>
  );
}

function setup(icons?: ComboNumberIcons) {
  const commits: Row[] = [];
  const user = userEvent.setup();
  render(<TestGrid onRowCommit={(r) => commits.push(r)} icons={icons} />);
  return { user, commits };
}

describe('parse/validate', () => {
  it('parses', () => {
    expect(parseComboValue('', cfg)).toBe(null);
    expect(parseComboValue('42', cfg)).toBe(42);
    expect(parseComboValue('TBD', cfg)).toBe('TBD');
    expect(parseComboValue('1.5', cfg)).toBe('1.5');
    expect(parseComboValue('1.5', { ...cfg, allowDecimals: true })).toBe(1.5);
    expect(isValidComboValue('abc', cfg)).toBe(false);
    expect(isValidComboValue(-1, cfg)).toBe(false);
    expect(isValidComboValue('N/A', cfg)).toBe(true);
  });

  it('converts to the backend string', () => {
    expect(toBackendValue(1200)).toBe('1200');
    expect(toBackendValue(1.5)).toBe('1.5');
    expect(toBackendValue('TBD')).toBe('TBD');
    expect(toBackendValue(null)).toBe('');
    expect(parseComboValue('', cfg)).toBe(null); // '' from the backend shows as an empty cell
  });
});

describe('combo cell interactions', () => {
  it('renders number right, string left, caret always visible', () => {
    setup();
    expect(cell(1).textContent).toContain('120');
    expect(cell(2).textContent).toContain('TBD');
    expect(within(cell(3)).getByLabelText('Open options')).toBeTruthy();
  });

  it('single click does not enter edit mode', async () => {
    const { user } = setup();
    await user.click(cell(1));
    expect(within(cell(1)).queryByTestId('combo-edit')).toBeNull();
  });

  it('double click enters edit mode with the current value', async () => {
    const { user } = setup();
    await user.dblClick(cell(1));
    const input = within(cell(1)).getByRole('combobox') as HTMLInputElement;
    expect(input.value).toBe('120');
  });

  it('typing a digit in view mode replaces the value and Enter commits', async () => {
    const { user, commits } = setup();
    await user.click(cell(1));
    await user.keyboard('7');
    const input = within(cell(1)).getByRole('combobox') as HTMLInputElement;
    expect(input.value).toBe('7');
    await user.keyboard('5{Enter}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe('75'));
  });

  it('typing a letter in view mode is ignored', async () => {
    const { user, commits } = setup();
    await user.click(cell(1));
    await user.keyboard('x');
    expect(within(cell(1)).queryByTestId('combo-edit')).toBeNull();
    expect(cell(1).textContent).toContain('120');
    expect(commits).toHaveLength(0);
  });

  it('letters are ignored inside the editor', async () => {
    const { user } = setup();
    await user.dblClick(cell(1));
    await user.keyboard('a9');
    const input = within(cell(1)).getByRole('combobox') as HTMLInputElement;
    expect(input.value).toBe('1209');
  });

  it('caret click enters edit mode and opens the list; picking commits', async () => {
    const { user, commits } = setup();
    await user.click(within(cell(1)).getByLabelText('Open options'));
    const listbox = await screen.findByRole('listbox');
    await user.click(within(listbox).getByText('Unlimited'));
    await waitFor(() => expect(commits.at(-1)?.hours).toBe('Unlimited'));
    expect(within(cell(1)).queryByTestId('combo-edit')).toBeNull();
    expect(cell(1).textContent).toContain('Unlimited');
  });

  it('keyboard: ArrowDown opens, arrows move, Enter selects and commits', async () => {
    const { user, commits } = setup();
    await user.dblClick(cell(3));
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeTruthy();
    await user.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe('TBD'));
  });

  it('Alt+ArrowDown on a focused view cell opens the list', async () => {
    const { user } = setup();
    await user.click(cell(3));
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(await screen.findByRole('listbox')).toBeTruthy();
  });

  it('typing with the list open edits the number; Enter commits the number', async () => {
    const { user, commits } = setup();
    await user.click(within(cell(3)).getByLabelText('Open options'));
    await screen.findByRole('listbox');
    await user.keyboard('42');
    expect(screen.getAllByRole('option')).toHaveLength(3); // not filtered
    await user.keyboard('{Enter}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe('42'));
  });

  it('digit replaces a selected string', async () => {
    const { user, commits } = setup();
    await user.dblClick(cell(2));
    await user.keyboard('8{Enter}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe('8'));
  });

  it('Backspace clears a selected string', async () => {
    const { user, commits } = setup();
    await user.dblClick(cell(2));
    await user.keyboard('{Backspace}{Enter}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe(''));
  });

  it('Delete in view mode clears the cell', async () => {
    const { user, commits } = setup();
    await user.click(cell(1));
    await user.keyboard('{Delete}{Enter}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe(''));
  });

  it('Escape reverts and exits, even with the list open', async () => {
    const { user, commits } = setup();
    await user.click(within(cell(1)).getByLabelText('Open options'));
    await screen.findByRole('listbox');
    await user.keyboard('99{Escape}');
    await waitFor(() => expect(within(cell(1)).queryByTestId('combo-edit')).toBeNull());
    expect(cell(1).textContent).toContain('120');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(commits).toHaveLength(0);
  });

  it('Tab commits the typed number', async () => {
    const { user, commits } = setup();
    await user.dblClick(cell(3));
    await user.keyboard('5{Tab}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe('5'));
  });

  it('edit-mode caret flips between ExpandMore (closed) and ExpandLess (open)', async () => {
    const { user } = setup();
    expect(within(cell(1)).getByTestId('ExpandMoreIcon')).toBeTruthy();
    await user.click(within(cell(1)).getByLabelText('Open options'));
    await screen.findByRole('listbox');
    expect(within(cell(1)).getByTestId('ExpandLessIcon')).toBeTruthy();
    await user.click(within(cell(1)).getByLabelText('Close options'));
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(within(cell(1)).getByTestId('ExpandMoreIcon')).toBeTruthy();
    await user.keyboard('{ArrowDown}');
    expect(within(cell(1)).getByTestId('ExpandLessIcon')).toBeTruthy();
  });

  it('custom icons are used for view, edit closed and edit open', async () => {
    const make = (name: string) => () => <svg data-testid={name} />;
    const icons = { view: make('view-icon'), editClosed: make('closed-icon'), editOpen: make('open-icon') };
    const { user } = setup(icons);
    expect(within(cell(1)).getByTestId('view-icon')).toBeTruthy();
    await user.dblClick(cell(1));
    expect(within(cell(1)).getByTestId('closed-icon')).toBeTruthy();
    await user.keyboard('{ArrowDown}');
    expect(within(cell(1)).getByTestId('open-icon')).toBeTruthy();
    await user.keyboard('{Alt>}{ArrowUp}{/Alt}');
    expect(within(cell(1)).getByTestId('closed-icon')).toBeTruthy();
  });

  it('backend strings show as typed numbers and save back as strings', async () => {
    const { user, commits } = setup();
    expect(cell(4).textContent).toContain('1,200');
    await user.dblClick(cell(4));
    const input = within(cell(4)).getByRole('combobox') as HTMLInputElement;
    expect(input.value).toBe('1200');
    await user.keyboard('5{Enter}');
    await waitFor(() => expect(commits.at(-1)?.hours).toBe('12005'));
  });

  it('stock number column still behaves the same', async () => {
    const { user, commits } = setup();
    await user.click(cell(1, 'quantity'));
    await user.keyboard('9{Enter}');
    await waitFor(() => expect(commits.at(-1)?.quantity).toBe(9));
  });
});
