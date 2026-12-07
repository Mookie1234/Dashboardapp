import deyecloudProxyHandler from "./proxy";

const widget = {
  proxyHandler: deyecloudProxyHandler,

  mappings: {
    latest: {
      endpoint: "station/latest",
    },
  },
};

export default widget;
