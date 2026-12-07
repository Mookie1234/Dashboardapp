import deyecloudProxyHandler from "./proxy";

const widget = {
  proxyHandler: deyecloudProxyHandler,

  mappings: {
    latest: {
      endpoint: "station/latest",
    },
    today: {
      endpoint: "station/history",
    },
  },
};

export default widget;
