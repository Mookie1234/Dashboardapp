import daikinonectaProxyHandler from "./proxy";

const widget = {
  proxyHandler: daikinonectaProxyHandler,

  mappings: {
    device: {
      endpoint: "gateway-devices",
    },
  },
};

export default widget;
