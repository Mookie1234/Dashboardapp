---
title: Daikin Onecta
description: Daikin Onecta Widget Configuration
---

Learn more about [Daikin Onecta](https://www.daikin.eu/en_us/product-group/control-systems/daikin-developer-portal.html).

Shows a Daikin air conditioner or heat pump (for example an Altherma) that is connected to the Onecta cloud.

Allowed fields: `["status", "indoor", "target", "outdoor", "leaving_water", "tank"]`.

Default fields: `["status", "indoor", "target", "outdoor"]`.

```yaml
widget:
  type: daikinonecta
  clientId: your-client-id
  clientSecret: your-client-secret
  refreshToken: your-refresh-token
  deviceId: Living room # optional, gateway device id or unit name, defaults to the first climate unit
```

The Onecta cloud API allows only 200 requests a day per account, so Homepage asks it for new data at most once every 10 minutes.

### Getting the credentials

1. Sign in to the [Daikin Developer Portal](https://developer.cloud.daikineurope.com) with the same account you use in the Onecta app.
2. Create an application. As the redirect URI, enter `https://localhost/callback` (any HTTPS address works, it only needs to match the one below). Note the client ID and client secret.
3. Open this address in a browser, with your client ID filled in, and sign in:

   ```
   https://idp.onecta.daikineurope.com/v1/oidc/authorize?response_type=code&client_id=YOUR_CLIENT_ID&redirect_uri=https%3A%2F%2Flocalhost%2Fcallback&scope=openid%20onecta%3Abasic.integration%20offline_access
   ```

4. The browser ends up on a page that doesn't load. Copy the `code` value from its address bar and, within a minute, exchange it for tokens:

   ```bash
   curl -X POST https://idp.onecta.daikineurope.com/v1/oidc/token \
     -d grant_type=authorization_code \
     -d code=THE_CODE \
     -d client_id=YOUR_CLIENT_ID \
     -d client_secret=YOUR_CLIENT_SECRET \
     -d redirect_uri=https://localhost/callback
   ```

5. Put the `refresh_token` from the answer in `refreshToken`.

Daikin gives out a new refresh token each time one is used. Homepage keeps the newest one in `daikinonecta-tokens.json` in your config folder, so that folder must be writable. If the widget ever says the login failed, repeat steps 3 to 5 and put the new token in your config.
