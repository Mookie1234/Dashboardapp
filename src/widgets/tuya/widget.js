import tuyaProxyHandler from "./proxy";

const widget = {
  proxyHandler: tuyaProxyHandler,

  mappings: {
    device: {
      endpoint: "device",
    },
  },
};

export default widget;
