/**
 * @jest-environment jsdom
 */
import React from 'react';
import { useLocalize } from '@librechat/client';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import type { Agents } from 'librechat-data-provider';
import { MessagePartsHostProvider, emptyToolCallChrome } from '../../../react/host';
import { createMessagePartsHost } from '../../../__fixtures__/partsHost';
import { initEnglish } from '../../../__fixtures__/i18n';
import Elicitation from '../Elicitation';

beforeAll(initEnglish);

const respond = jest.fn();

function Host({ children }: { children: React.ReactNode }): React.ReactElement {
  const localize = useLocalize();
  return (
    <MessagePartsHostProvider
      host={createMessagePartsHost({
        useToolCallChrome: () => ({
          ...emptyToolCallChrome(),
          localize,
          respondMCPElicitation: respond,
        }),
      })}
    >
      {children}
    </MessagePartsHostProvider>
  );
}

const confirmation: Agents.MCPElicitation = {
  id: 'form-1',
  serverName: 'gmail',
  message: 'Remove the label "Inbox"?',
  requestedSchema: {
    type: 'object',
    properties: {
      choice: {
        type: 'string',
        title: 'Choice',
        oneOf: [
          { const: 'ALLOW_ONCE', title: 'Allow once' },
          { const: 'DENY_ONCE', title: 'Deny once' },
        ],
      },
      count: { type: 'integer', title: 'Count' },
      notify: { type: 'boolean', title: 'Notify' },
      tags: { type: 'array', title: 'Tags', items: { type: 'string', enum: ['a', 'b'] } },
    },
    required: ['choice'],
  },
};

describe('Elicitation', () => {
  beforeEach(() => {
    respond.mockReset();
    respond.mockResolvedValue({ success: true });
  });

  it('renders the requested fields and submits typed content once required ones are filled', async () => {
    render(
      <Host>
        <Elicitation elicitation={confirmation} />
      </Host>,
    );
    expect(screen.getByText('gmail is asking for your input')).toBeInTheDocument();
    expect(screen.getByText(confirmation.message)).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Allow once/ }));
    fireEvent.change(screen.getByLabelText('Count'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Notify' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /b/ }));
    fireEvent.click(submit);

    await waitFor(() =>
      expect(respond).toHaveBeenCalledWith('form-1', {
        action: 'accept',
        content: { choice: 'ALLOW_ONCE', count: 3, notify: true, tags: ['b'] },
      }),
    );
    expect(screen.getByRole('button', { name: 'Decline' })).toBeDisabled();
  });

  it('declines without content', async () => {
    render(
      <Host>
        <Elicitation elicitation={confirmation} />
      </Host>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('form-1', { action: 'decline' }));
  });

  it('keeps the form usable and says so when the answer cannot be sent', async () => {
    respond.mockRejectedValueOnce(new Error('400'));
    render(
      <Host>
        <Elicitation elicitation={confirmation} />
      </Host>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findByText("Your answer couldn't be sent. Check it and try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });
});
