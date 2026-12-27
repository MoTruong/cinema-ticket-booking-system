// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { useFormMutation } from './use-form-mutation';

const schema = z.object({ fullName: z.string(), phone: z.string() });

describe('useFormMutation', () => {
  it('keeps fields the user edited when reactive values change (background refetch)', () => {
    const { result, rerender } = renderHook(
      ({ values }) =>
        useFormMutation({
          schema,
          values,
          allowedFields: ['fullName', 'phone'],
          mutateAsync: async () => undefined,
        }),
      { initialProps: { values: { fullName: 'An', phone: '' } } },
    );

    act(() => result.current.form.setValue('fullName', 'An Nguyen', { shouldDirty: true }));
    rerender({ values: { fullName: 'An', phone: '0901234567' } });

    expect(result.current.form.getValues()).toEqual({
      fullName: 'An Nguyen',
      phone: '0901234567',
    });
  });
});
