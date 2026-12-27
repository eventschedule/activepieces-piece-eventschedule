import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { apiRequest } from './client';

export const eventscheduleAuth = PieceAuth.CustomAuth({
  description: `
1. Sign in to Event Schedule and open **Settings > Developers**.
2. Turn API access on and copy the key. It is shown once and lasts a year.
3. Paste it below. If you run Event Schedule yourself, change the Base URL to the address of your install.
`,
  required: true,
  props: {
    base_url: Property.ShortText({
      displayName: 'Base URL',
      description: 'https://eventschedule.com, or the address of your own install',
      required: true,
      defaultValue: 'https://eventschedule.com',
    }),
    api_key: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'Settings > Developers in Event Schedule',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      await apiRequest(auth, HttpMethod.GET, '/schedules', { query: { per_page: '1' } });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'The connection failed' };
    }
  },
});
