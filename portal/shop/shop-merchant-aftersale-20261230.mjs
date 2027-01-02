import {digitalProofReference,renderDigitalProofInput,renderDigitalProofStatus} from "./digital-service-proof-20270102.mjs?v=closed-candidate";
import {loadOrderFeatureFlags,mountOrderJourney} from "./order-journey-20270102.mjs?v=closed-20270102";
import {validatePilotPin,validPilotQuote} from "./phone-pilot-ui.mjs?v=phone-pilot-closed-20261231";
import {makePhoneRecipientApi,mountPhoneOffer,attachPhoneOrder} from "./phone-recipient-ui-20261231.mjs?v=phone-checkout-clarity-20270102";
import {makeAfterSaleApi,mountAfterSale,mountAfterSaleQueue} from "./after-sale-20261230.mjs?v=aftersale-20261230";
import {renderPilotOrder} from "./mixed-pilot-ui-v4.mjs?v=fixed-pilot-8f17";
import {createMixedBrowserApi,attachMixedCreditOption,mountMixedDirectCheckout,createMixedWalletClient,createMixedAdminWalletClient,renderMixedOrderCard} from "./mixed-member-wallet-ui-v4.mjs?v=credit-query-20270102-2045";
const MIXED_UI_READY=true; // separate controlled activation; normal V3 untouched
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/version.js
var version;
var init_version = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/version.js"() {
    version = "1.2.3";
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/errors.js
var BaseError;
var init_errors = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/errors.js"() {
    init_version();
    BaseError = class _BaseError extends Error {
      static {
        __name(this, "BaseError");
      }
      constructor(shortMessage, args = {}) {
        const details = args.cause instanceof _BaseError ? args.cause.details : args.cause?.message ? args.cause.message : args.details;
        const docsPath3 = args.cause instanceof _BaseError ? args.cause.docsPath || args.docsPath : args.docsPath;
        const message = [
          shortMessage || "An error occurred.",
          "",
          ...args.metaMessages ? [...args.metaMessages, ""] : [],
          ...docsPath3 ? [`Docs: https://abitype.dev${docsPath3}`] : [],
          ...details ? [`Details: ${details}`] : [],
          `Version: abitype@${version}`
        ].join("\n");
        super(message);
        Object.defineProperty(this, "details", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: void 0
        });
        Object.defineProperty(this, "docsPath", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: void 0
        });
        Object.defineProperty(this, "metaMessages", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: void 0
        });
        Object.defineProperty(this, "shortMessage", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: void 0
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "AbiTypeError"
        });
        if (args.cause)
          this.cause = args.cause;
        this.details = details;
        this.docsPath = docsPath3;
        this.metaMessages = args.metaMessages;
        this.shortMessage = shortMessage;
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/regex.js
function execTyped(regex, string) {
  const match = regex.exec(string);
  return match?.groups;
}
var bytesRegex, integerRegex, isTupleRegex;
var init_regex = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/regex.js"() {
    __name(execTyped, "execTyped");
    bytesRegex = /^bytes([1-9]|1[0-9]|2[0-9]|3[0-2])?$/;
    integerRegex = /^u?int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?$/;
    isTupleRegex = /^\(.+?\).*?$/;
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/formatAbiParameter.js
function formatAbiParameter(abiParameter) {
  let type = abiParameter.type;
  if (tupleRegex.test(abiParameter.type) && "components" in abiParameter) {
    type = "(";
    const length = abiParameter.components.length;
    for (let i = 0; i < length; i++) {
      const component = abiParameter.components[i];
      type += formatAbiParameter(component);
      if (i < length - 1)
        type += ", ";
    }
    const result = execTyped(tupleRegex, abiParameter.type);
    type += `)${result?.array || ""}`;
    return formatAbiParameter({
      ...abiParameter,
      type
    });
  }
  if ("indexed" in abiParameter && abiParameter.indexed)
    type = `${type} indexed`;
  if (abiParameter.name)
    return `${type} ${abiParameter.name}`;
  return type;
}
var tupleRegex;
var init_formatAbiParameter = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/formatAbiParameter.js"() {
    init_regex();
    tupleRegex = /^tuple(?<array>(\[(\d*)\])*)$/;
    __name(formatAbiParameter, "formatAbiParameter");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/formatAbiParameters.js
function formatAbiParameters(abiParameters) {
  let params = "";
  const length = abiParameters.length;
  for (let i = 0; i < length; i++) {
    const abiParameter = abiParameters[i];
    params += formatAbiParameter(abiParameter);
    if (i !== length - 1)
      params += ", ";
  }
  return params;
}
var init_formatAbiParameters = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/formatAbiParameters.js"() {
    init_formatAbiParameter();
    __name(formatAbiParameters, "formatAbiParameters");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/formatAbiItem.js
function formatAbiItem(abiItem) {
  if (abiItem.type === "function")
    return `function ${abiItem.name}(${formatAbiParameters(abiItem.inputs)})${abiItem.stateMutability && abiItem.stateMutability !== "nonpayable" ? ` ${abiItem.stateMutability}` : ""}${abiItem.outputs?.length ? ` returns (${formatAbiParameters(abiItem.outputs)})` : ""}`;
  if (abiItem.type === "event")
    return `event ${abiItem.name}(${formatAbiParameters(abiItem.inputs)})`;
  if (abiItem.type === "error")
    return `error ${abiItem.name}(${formatAbiParameters(abiItem.inputs)})`;
  if (abiItem.type === "constructor")
    return `constructor(${formatAbiParameters(abiItem.inputs)})${abiItem.stateMutability === "payable" ? " payable" : ""}`;
  if (abiItem.type === "fallback")
    return `fallback() external${abiItem.stateMutability === "payable" ? " payable" : ""}`;
  return "receive() external payable";
}
var init_formatAbiItem = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/formatAbiItem.js"() {
    init_formatAbiParameters();
    __name(formatAbiItem, "formatAbiItem");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/signatures.js
function isErrorSignature(signature) {
  return errorSignatureRegex.test(signature);
}
function execErrorSignature(signature) {
  return execTyped(errorSignatureRegex, signature);
}
function isEventSignature(signature) {
  return eventSignatureRegex.test(signature);
}
function execEventSignature(signature) {
  return execTyped(eventSignatureRegex, signature);
}
function isFunctionSignature(signature) {
  return functionSignatureRegex.test(signature);
}
function execFunctionSignature(signature) {
  return execTyped(functionSignatureRegex, signature);
}
function isStructSignature(signature) {
  return structSignatureRegex.test(signature);
}
function execStructSignature(signature) {
  return execTyped(structSignatureRegex, signature);
}
function isConstructorSignature(signature) {
  return constructorSignatureRegex.test(signature);
}
function execConstructorSignature(signature) {
  return execTyped(constructorSignatureRegex, signature);
}
function isFallbackSignature(signature) {
  return fallbackSignatureRegex.test(signature);
}
function execFallbackSignature(signature) {
  return execTyped(fallbackSignatureRegex, signature);
}
function isReceiveSignature(signature) {
  return receiveSignatureRegex.test(signature);
}
var errorSignatureRegex, eventSignatureRegex, functionSignatureRegex, structSignatureRegex, constructorSignatureRegex, fallbackSignatureRegex, receiveSignatureRegex, eventModifiers, functionModifiers;
var init_signatures = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/signatures.js"() {
    init_regex();
    errorSignatureRegex = /^error (?<name>[a-zA-Z$_][a-zA-Z0-9$_]*)\((?<parameters>.*?)\)$/;
    __name(isErrorSignature, "isErrorSignature");
    __name(execErrorSignature, "execErrorSignature");
    eventSignatureRegex = /^event (?<name>[a-zA-Z$_][a-zA-Z0-9$_]*)\((?<parameters>.*?)\)$/;
    __name(isEventSignature, "isEventSignature");
    __name(execEventSignature, "execEventSignature");
    functionSignatureRegex = /^function (?<name>[a-zA-Z$_][a-zA-Z0-9$_]*)\((?<parameters>.*?)\)(?: (?<scope>external|public{1}))?(?: (?<stateMutability>pure|view|nonpayable|payable{1}))?(?: returns\s?\((?<returns>.*?)\))?$/;
    __name(isFunctionSignature, "isFunctionSignature");
    __name(execFunctionSignature, "execFunctionSignature");
    structSignatureRegex = /^struct (?<name>[a-zA-Z$_][a-zA-Z0-9$_]*) \{(?<properties>.*?)\}$/;
    __name(isStructSignature, "isStructSignature");
    __name(execStructSignature, "execStructSignature");
    constructorSignatureRegex = /^constructor\((?<parameters>.*?)\)(?:\s(?<stateMutability>payable{1}))?$/;
    __name(isConstructorSignature, "isConstructorSignature");
    __name(execConstructorSignature, "execConstructorSignature");
    fallbackSignatureRegex = /^fallback\(\) external(?:\s(?<stateMutability>payable{1}))?$/;
    __name(isFallbackSignature, "isFallbackSignature");
    __name(execFallbackSignature, "execFallbackSignature");
    receiveSignatureRegex = /^receive\(\) external payable$/;
    __name(isReceiveSignature, "isReceiveSignature");
    eventModifiers = /* @__PURE__ */ new Set(["indexed"]);
    functionModifiers = /* @__PURE__ */ new Set([
      "calldata",
      "memory",
      "storage"
    ]);
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/abiItem.js
var UnknownTypeError, UnknownSolidityTypeError;
var init_abiItem = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/abiItem.js"() {
    init_errors();
    UnknownTypeError = class extends BaseError {
      static {
        __name(this, "UnknownTypeError");
      }
      constructor({ type }) {
        super("Unknown type.", {
          metaMessages: [
            `Type "${type}" is not a valid ABI type. Perhaps you forgot to include a struct signature?`
          ]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "UnknownTypeError"
        });
      }
    };
    UnknownSolidityTypeError = class extends BaseError {
      static {
        __name(this, "UnknownSolidityTypeError");
      }
      constructor({ type }) {
        super("Unknown type.", {
          metaMessages: [`Type "${type}" is not a valid ABI type.`]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "UnknownSolidityTypeError"
        });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/abiParameter.js
var InvalidParameterError, SolidityProtectedKeywordError, InvalidModifierError, InvalidFunctionModifierError, InvalidAbiTypeParameterError;
var init_abiParameter = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/abiParameter.js"() {
    init_errors();
    InvalidParameterError = class extends BaseError {
      static {
        __name(this, "InvalidParameterError");
      }
      constructor({ param }) {
        super("Invalid ABI parameter.", {
          details: param
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "InvalidParameterError"
        });
      }
    };
    SolidityProtectedKeywordError = class extends BaseError {
      static {
        __name(this, "SolidityProtectedKeywordError");
      }
      constructor({ param, name }) {
        super("Invalid ABI parameter.", {
          details: param,
          metaMessages: [
            `"${name}" is a protected Solidity keyword. More info: https://docs.soliditylang.org/en/latest/cheatsheet.html`
          ]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "SolidityProtectedKeywordError"
        });
      }
    };
    InvalidModifierError = class extends BaseError {
      static {
        __name(this, "InvalidModifierError");
      }
      constructor({ param, type, modifier }) {
        super("Invalid ABI parameter.", {
          details: param,
          metaMessages: [
            `Modifier "${modifier}" not allowed${type ? ` in "${type}" type` : ""}.`
          ]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "InvalidModifierError"
        });
      }
    };
    InvalidFunctionModifierError = class extends BaseError {
      static {
        __name(this, "InvalidFunctionModifierError");
      }
      constructor({ param, type, modifier }) {
        super("Invalid ABI parameter.", {
          details: param,
          metaMessages: [
            `Modifier "${modifier}" not allowed${type ? ` in "${type}" type` : ""}.`,
            `Data location can only be specified for array, struct, or mapping types, but "${modifier}" was given.`
          ]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "InvalidFunctionModifierError"
        });
      }
    };
    InvalidAbiTypeParameterError = class extends BaseError {
      static {
        __name(this, "InvalidAbiTypeParameterError");
      }
      constructor({ abiParameter }) {
        super("Invalid ABI parameter.", {
          details: JSON.stringify(abiParameter, null, 2),
          metaMessages: ["ABI parameter type is invalid."]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "InvalidAbiTypeParameterError"
        });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/signature.js
var InvalidSignatureError, UnknownSignatureError, InvalidStructSignatureError;
var init_signature = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/signature.js"() {
    init_errors();
    InvalidSignatureError = class extends BaseError {
      static {
        __name(this, "InvalidSignatureError");
      }
      constructor({ signature, type }) {
        super(`Invalid ${type} signature.`, {
          details: signature
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "InvalidSignatureError"
        });
      }
    };
    UnknownSignatureError = class extends BaseError {
      static {
        __name(this, "UnknownSignatureError");
      }
      constructor({ signature }) {
        super("Unknown signature.", {
          details: signature
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "UnknownSignatureError"
        });
      }
    };
    InvalidStructSignatureError = class extends BaseError {
      static {
        __name(this, "InvalidStructSignatureError");
      }
      constructor({ signature }) {
        super("Invalid struct signature.", {
          details: signature,
          metaMessages: ["No properties exist."]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "InvalidStructSignatureError"
        });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/struct.js
var CircularReferenceError;
var init_struct = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/struct.js"() {
    init_errors();
    CircularReferenceError = class extends BaseError {
      static {
        __name(this, "CircularReferenceError");
      }
      constructor({ type }) {
        super("Circular reference detected.", {
          metaMessages: [`Struct "${type}" is a circular reference.`]
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "CircularReferenceError"
        });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/splitParameters.js
var InvalidParenthesisError;
var init_splitParameters = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/errors/splitParameters.js"() {
    init_errors();
    InvalidParenthesisError = class extends BaseError {
      static {
        __name(this, "InvalidParenthesisError");
      }
      constructor({ current, depth }) {
        super("Unbalanced parentheses.", {
          metaMessages: [
            `"${current.trim()}" has too many ${depth > 0 ? "opening" : "closing"} parentheses.`
          ],
          details: `Depth "${depth}"`
        });
        Object.defineProperty(this, "name", {
          enumerable: true,
          configurable: true,
          writable: true,
          value: "InvalidParenthesisError"
        });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/cache.js
function getParameterCacheKey(param, type, structs) {
  let structKey = "";
  if (structs)
    for (const struct of Object.entries(structs)) {
      if (!struct)
        continue;
      let propertyKey = "";
      for (const property of struct[1]) {
        propertyKey += `[${property.type}${property.name ? `:${property.name}` : ""}]`;
      }
      structKey += `(${struct[0]}{${propertyKey}})`;
    }
  if (type)
    return `${type}:${param}${structKey}`;
  return `${param}${structKey}`;
}
var parameterCache;
var init_cache = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/cache.js"() {
    __name(getParameterCacheKey, "getParameterCacheKey");
    parameterCache = /* @__PURE__ */ new Map([
      // Unnamed
      ["address", { type: "address" }],
      ["bool", { type: "bool" }],
      ["bytes", { type: "bytes" }],
      ["bytes32", { type: "bytes32" }],
      ["int", { type: "int256" }],
      ["int256", { type: "int256" }],
      ["string", { type: "string" }],
      ["uint", { type: "uint256" }],
      ["uint8", { type: "uint8" }],
      ["uint16", { type: "uint16" }],
      ["uint24", { type: "uint24" }],
      ["uint32", { type: "uint32" }],
      ["uint64", { type: "uint64" }],
      ["uint96", { type: "uint96" }],
      ["uint112", { type: "uint112" }],
      ["uint160", { type: "uint160" }],
      ["uint192", { type: "uint192" }],
      ["uint256", { type: "uint256" }],
      // Named
      ["address owner", { type: "address", name: "owner" }],
      ["address to", { type: "address", name: "to" }],
      ["bool approved", { type: "bool", name: "approved" }],
      ["bytes _data", { type: "bytes", name: "_data" }],
      ["bytes data", { type: "bytes", name: "data" }],
      ["bytes signature", { type: "bytes", name: "signature" }],
      ["bytes32 hash", { type: "bytes32", name: "hash" }],
      ["bytes32 r", { type: "bytes32", name: "r" }],
      ["bytes32 root", { type: "bytes32", name: "root" }],
      ["bytes32 s", { type: "bytes32", name: "s" }],
      ["string name", { type: "string", name: "name" }],
      ["string symbol", { type: "string", name: "symbol" }],
      ["string tokenURI", { type: "string", name: "tokenURI" }],
      ["uint tokenId", { type: "uint256", name: "tokenId" }],
      ["uint8 v", { type: "uint8", name: "v" }],
      ["uint256 balance", { type: "uint256", name: "balance" }],
      ["uint256 tokenId", { type: "uint256", name: "tokenId" }],
      ["uint256 value", { type: "uint256", name: "value" }],
      // Indexed
      [
        "event:address indexed from",
        { type: "address", name: "from", indexed: true }
      ],
      ["event:address indexed to", { type: "address", name: "to", indexed: true }],
      [
        "event:uint indexed tokenId",
        { type: "uint256", name: "tokenId", indexed: true }
      ],
      [
        "event:uint256 indexed tokenId",
        { type: "uint256", name: "tokenId", indexed: true }
      ]
    ]);
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/utils.js
function parseSignature(signature, structs = {}) {
  if (isFunctionSignature(signature))
    return parseFunctionSignature(signature, structs);
  if (isEventSignature(signature))
    return parseEventSignature(signature, structs);
  if (isErrorSignature(signature))
    return parseErrorSignature(signature, structs);
  if (isConstructorSignature(signature))
    return parseConstructorSignature(signature, structs);
  if (isFallbackSignature(signature))
    return parseFallbackSignature(signature);
  if (isReceiveSignature(signature))
    return {
      type: "receive",
      stateMutability: "payable"
    };
  throw new UnknownSignatureError({ signature });
}
function parseFunctionSignature(signature, structs = {}) {
  const match = execFunctionSignature(signature);
  if (!match)
    throw new InvalidSignatureError({ signature, type: "function" });
  const inputParams = splitParameters(match.parameters);
  const inputs = [];
  const inputLength = inputParams.length;
  for (let i = 0; i < inputLength; i++) {
    inputs.push(parseAbiParameter(inputParams[i], {
      modifiers: functionModifiers,
      structs,
      type: "function"
    }));
  }
  const outputs = [];
  if (match.returns) {
    const outputParams = splitParameters(match.returns);
    const outputLength = outputParams.length;
    for (let i = 0; i < outputLength; i++) {
      outputs.push(parseAbiParameter(outputParams[i], {
        modifiers: functionModifiers,
        structs,
        type: "function"
      }));
    }
  }
  return {
    name: match.name,
    type: "function",
    stateMutability: match.stateMutability ?? "nonpayable",
    inputs,
    outputs
  };
}
function parseEventSignature(signature, structs = {}) {
  const match = execEventSignature(signature);
  if (!match)
    throw new InvalidSignatureError({ signature, type: "event" });
  const params = splitParameters(match.parameters);
  const abiParameters = [];
  const length = params.length;
  for (let i = 0; i < length; i++)
    abiParameters.push(parseAbiParameter(params[i], {
      modifiers: eventModifiers,
      structs,
      type: "event"
    }));
  return { name: match.name, type: "event", inputs: abiParameters };
}
function parseErrorSignature(signature, structs = {}) {
  const match = execErrorSignature(signature);
  if (!match)
    throw new InvalidSignatureError({ signature, type: "error" });
  const params = splitParameters(match.parameters);
  const abiParameters = [];
  const length = params.length;
  for (let i = 0; i < length; i++)
    abiParameters.push(parseAbiParameter(params[i], { structs, type: "error" }));
  return { name: match.name, type: "error", inputs: abiParameters };
}
function parseConstructorSignature(signature, structs = {}) {
  const match = execConstructorSignature(signature);
  if (!match)
    throw new InvalidSignatureError({ signature, type: "constructor" });
  const params = splitParameters(match.parameters);
  const abiParameters = [];
  const length = params.length;
  for (let i = 0; i < length; i++)
    abiParameters.push(parseAbiParameter(params[i], { structs, type: "constructor" }));
  return {
    type: "constructor",
    stateMutability: match.stateMutability ?? "nonpayable",
    inputs: abiParameters
  };
}
function parseFallbackSignature(signature) {
  const match = execFallbackSignature(signature);
  if (!match)
    throw new InvalidSignatureError({ signature, type: "fallback" });
  return {
    type: "fallback",
    stateMutability: match.stateMutability ?? "nonpayable"
  };
}
function parseAbiParameter(param, options) {
  const parameterCacheKey = getParameterCacheKey(param, options?.type, options?.structs);
  if (parameterCache.has(parameterCacheKey))
    return parameterCache.get(parameterCacheKey);
  const isTuple = isTupleRegex.test(param);
  const match = execTyped(isTuple ? abiParameterWithTupleRegex : abiParameterWithoutTupleRegex, param);
  if (!match)
    throw new InvalidParameterError({ param });
  if (match.name && isSolidityKeyword(match.name))
    throw new SolidityProtectedKeywordError({ param, name: match.name });
  const name = match.name ? { name: match.name } : {};
  const indexed = match.modifier === "indexed" ? { indexed: true } : {};
  const structs = options?.structs ?? {};
  let type;
  let components = {};
  if (isTuple) {
    type = "tuple";
    const params = splitParameters(match.type);
    const components_ = [];
    const length = params.length;
    for (let i = 0; i < length; i++) {
      components_.push(parseAbiParameter(params[i], { structs }));
    }
    components = { components: components_ };
  } else if (match.type in structs) {
    type = "tuple";
    components = { components: structs[match.type] };
  } else if (dynamicIntegerRegex.test(match.type)) {
    type = `${match.type}256`;
  } else if (match.type === "address payable") {
    type = "address";
  } else {
    type = match.type;
    if (!(options?.type === "struct") && !isSolidityType(type))
      throw new UnknownSolidityTypeError({ type });
  }
  if (match.modifier) {
    if (!options?.modifiers?.has?.(match.modifier))
      throw new InvalidModifierError({
        param,
        type: options?.type,
        modifier: match.modifier
      });
    if (functionModifiers.has(match.modifier) && !isValidDataLocation(type, !!match.array))
      throw new InvalidFunctionModifierError({
        param,
        type: options?.type,
        modifier: match.modifier
      });
  }
  const abiParameter = {
    type: `${type}${match.array ?? ""}`,
    ...name,
    ...indexed,
    ...components
  };
  parameterCache.set(parameterCacheKey, abiParameter);
  return abiParameter;
}
function splitParameters(params, result = [], current = "", depth = 0) {
  const length = params.trim().length;
  for (let i = 0; i < length; i++) {
    const char = params[i];
    const tail = params.slice(i + 1);
    switch (char) {
      case ",":
        return depth === 0 ? splitParameters(tail, [...result, current.trim()]) : splitParameters(tail, result, `${current}${char}`, depth);
      case "(":
        return splitParameters(tail, result, `${current}${char}`, depth + 1);
      case ")":
        return splitParameters(tail, result, `${current}${char}`, depth - 1);
      default:
        return splitParameters(tail, result, `${current}${char}`, depth);
    }
  }
  if (current === "")
    return result;
  if (depth !== 0)
    throw new InvalidParenthesisError({ current, depth });
  result.push(current.trim());
  return result;
}
function isSolidityType(type) {
  return type === "address" || type === "bool" || type === "function" || type === "string" || bytesRegex.test(type) || integerRegex.test(type);
}
function isSolidityKeyword(name) {
  return name === "address" || name === "bool" || name === "function" || name === "string" || name === "tuple" || bytesRegex.test(name) || integerRegex.test(name) || protectedKeywordsRegex.test(name);
}
function isValidDataLocation(type, isArray) {
  return isArray || type === "bytes" || type === "string" || type === "tuple";
}
var abiParameterWithoutTupleRegex, abiParameterWithTupleRegex, dynamicIntegerRegex, protectedKeywordsRegex;
var init_utils = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/utils.js"() {
    init_regex();
    init_abiItem();
    init_abiParameter();
    init_signature();
    init_splitParameters();
    init_cache();
    init_signatures();
    __name(parseSignature, "parseSignature");
    __name(parseFunctionSignature, "parseFunctionSignature");
    __name(parseEventSignature, "parseEventSignature");
    __name(parseErrorSignature, "parseErrorSignature");
    __name(parseConstructorSignature, "parseConstructorSignature");
    __name(parseFallbackSignature, "parseFallbackSignature");
    abiParameterWithoutTupleRegex = /^(?<type>[a-zA-Z$_][a-zA-Z0-9$_]*(?:\spayable)?)(?<array>(?:\[\d*?\])+?)?(?:\s(?<modifier>calldata|indexed|memory|storage{1}))?(?:\s(?<name>[a-zA-Z$_][a-zA-Z0-9$_]*))?$/;
    abiParameterWithTupleRegex = /^\((?<type>.+?)\)(?<array>(?:\[\d*?\])+?)?(?:\s(?<modifier>calldata|indexed|memory|storage{1}))?(?:\s(?<name>[a-zA-Z$_][a-zA-Z0-9$_]*))?$/;
    dynamicIntegerRegex = /^u?int$/;
    __name(parseAbiParameter, "parseAbiParameter");
    __name(splitParameters, "splitParameters");
    __name(isSolidityType, "isSolidityType");
    protectedKeywordsRegex = /^(?:after|alias|anonymous|apply|auto|byte|calldata|case|catch|constant|copyof|default|defined|error|event|external|false|final|function|immutable|implements|in|indexed|inline|internal|let|mapping|match|memory|mutable|null|of|override|partial|private|promise|public|pure|reference|relocatable|return|returns|sizeof|static|storage|struct|super|supports|switch|this|true|try|typedef|typeof|var|view|virtual)$/;
    __name(isSolidityKeyword, "isSolidityKeyword");
    __name(isValidDataLocation, "isValidDataLocation");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/structs.js
function parseStructs(signatures) {
  const shallowStructs = {};
  const signaturesLength = signatures.length;
  for (let i = 0; i < signaturesLength; i++) {
    const signature = signatures[i];
    if (!isStructSignature(signature))
      continue;
    const match = execStructSignature(signature);
    if (!match)
      throw new InvalidSignatureError({ signature, type: "struct" });
    const properties = match.properties.split(";");
    const components = [];
    const propertiesLength = properties.length;
    for (let k = 0; k < propertiesLength; k++) {
      const property = properties[k];
      const trimmed = property.trim();
      if (!trimmed)
        continue;
      const abiParameter = parseAbiParameter(trimmed, {
        type: "struct"
      });
      components.push(abiParameter);
    }
    if (!components.length)
      throw new InvalidStructSignatureError({ signature });
    shallowStructs[match.name] = components;
  }
  const resolvedStructs = {};
  const entries = Object.entries(shallowStructs);
  const entriesLength = entries.length;
  for (let i = 0; i < entriesLength; i++) {
    const [name, parameters] = entries[i];
    resolvedStructs[name] = resolveStructs(parameters, shallowStructs);
  }
  return resolvedStructs;
}
function resolveStructs(abiParameters = [], structs = {}, ancestors = /* @__PURE__ */ new Set()) {
  const components = [];
  const length = abiParameters.length;
  for (let i = 0; i < length; i++) {
    const abiParameter = abiParameters[i];
    const isTuple = isTupleRegex.test(abiParameter.type);
    if (isTuple)
      components.push(abiParameter);
    else {
      const match = execTyped(typeWithoutTupleRegex, abiParameter.type);
      if (!match?.type)
        throw new InvalidAbiTypeParameterError({ abiParameter });
      const { array, type } = match;
      if (type in structs) {
        if (ancestors.has(type))
          throw new CircularReferenceError({ type });
        components.push({
          ...abiParameter,
          type: `tuple${array ?? ""}`,
          components: resolveStructs(structs[type], structs, /* @__PURE__ */ new Set([...ancestors, type]))
        });
      } else {
        if (isSolidityType(type))
          components.push(abiParameter);
        else
          throw new UnknownTypeError({ type });
      }
    }
  }
  return components;
}
var typeWithoutTupleRegex;
var init_structs = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/runtime/structs.js"() {
    init_regex();
    init_abiItem();
    init_abiParameter();
    init_signature();
    init_struct();
    init_signatures();
    init_utils();
    __name(parseStructs, "parseStructs");
    typeWithoutTupleRegex = /^(?<type>[a-zA-Z$_][a-zA-Z0-9$_]*)(?<array>(?:\[\d*?\])+?)?$/;
    __name(resolveStructs, "resolveStructs");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/parseAbi.js
function parseAbi(signatures) {
  const structs = parseStructs(signatures);
  const abi2 = [];
  const length = signatures.length;
  for (let i = 0; i < length; i++) {
    const signature = signatures[i];
    if (isStructSignature(signature))
      continue;
    abi2.push(parseSignature(signature, structs));
  }
  return abi2;
}
var init_parseAbi = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/human-readable/parseAbi.js"() {
    init_signatures();
    init_structs();
    init_utils();
    __name(parseAbi, "parseAbi");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/exports/index.js
var init_exports = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/abitype/dist/esm/exports/index.js"() {
    init_formatAbiItem();
    init_parseAbi();
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/formatAbiItem.js
function formatAbiItem2(abiItem, { includeName = false } = {}) {
  if (abiItem.type !== "function" && abiItem.type !== "event" && abiItem.type !== "error")
    throw new InvalidDefinitionTypeError(abiItem.type);
  return `${abiItem.name}(${formatAbiParams(abiItem.inputs, { includeName })})`;
}
function formatAbiParams(params, { includeName = false } = {}) {
  if (!params)
    return "";
  return params.map((param) => formatAbiParam(param, { includeName })).join(includeName ? ", " : ",");
}
function formatAbiParam(param, { includeName }) {
  if (param.type.startsWith("tuple")) {
    return `(${formatAbiParams(param.components, { includeName })})${param.type.slice("tuple".length)}`;
  }
  return param.type + (includeName && param.name ? ` ${param.name}` : "");
}
var init_formatAbiItem2 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/formatAbiItem.js"() {
    init_abi();
    __name(formatAbiItem2, "formatAbiItem");
    __name(formatAbiParams, "formatAbiParams");
    __name(formatAbiParam, "formatAbiParam");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/size.js
function size(value) {
  if (typeof value === "string" && value.startsWith("0x"))
    return Math.ceil((value.length - 2) / 2);
  return value.length;
}
var init_size = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/size.js"() {
    __name(size, "size");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/version.js
var version2;
var init_version2 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/version.js"() {
    version2 = "2.58.13";
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/base.js
function walk(err, fn) {
  if (fn?.(err))
    return err;
  if (err && typeof err === "object" && "cause" in err && err.cause !== void 0)
    return walk(err.cause, fn);
  return fn ? null : err;
}
var errorConfig, BaseError2;
var init_base = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/base.js"() {
    init_version2();
    errorConfig = {
      getDocsUrl: /* @__PURE__ */ __name(({ docsBaseUrl, docsPath: docsPath3 = "", docsSlug }) => docsPath3 ? `${docsBaseUrl ?? "https://viem.sh"}${docsPath3}${docsSlug ? `#${docsSlug}` : ""}` : void 0, "getDocsUrl"),
      version: `viem@${version2}`
    };
    BaseError2 = class _BaseError extends Error {
      static {
        __name(this, "BaseError");
      }
      details;
      docsPath;
      metaMessages;
      shortMessage;
      version;
      name = "BaseError";
      constructor(shortMessage, args = {}) {
        const details = (() => {
          if (args.cause instanceof _BaseError)
            return args.cause.details;
          if (args.cause?.message)
            return args.cause.message;
          return args.details;
        })();
        const docsPath3 = (() => {
          if (args.cause instanceof _BaseError)
            return args.cause.docsPath || args.docsPath;
          return args.docsPath;
        })();
        const docsUrl = errorConfig.getDocsUrl?.({ ...args, docsPath: docsPath3 });
        const message = [
          shortMessage || "An error occurred.",
          "",
          ...args.metaMessages ? [...args.metaMessages, ""] : [],
          ...docsUrl ? [`Docs: ${docsUrl}`] : [],
          ...details ? [`Details: ${details}`] : [],
          ...errorConfig.version ? [`Version: ${errorConfig.version}`] : []
        ].join("\n");
        super(message, args.cause ? { cause: args.cause } : void 0);
        this.details = details;
        this.docsPath = docsPath3;
        this.metaMessages = args.metaMessages;
        this.name = args.name ?? this.name;
        this.shortMessage = shortMessage;
        this.version = version2;
      }
      walk(fn) {
        return walk(this, fn);
      }
    };
    __name(walk, "walk");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/abi.js
var AbiDecodingDataSizeTooSmallError, AbiDecodingZeroDataError, AbiEncodingArrayLengthMismatchError, AbiEncodingBytesSizeMismatchError, AbiEncodingLengthMismatchError, AbiFunctionNotFoundError, AbiFunctionOutputsNotFoundError, AbiFunctionSignatureNotFoundError, AbiItemAmbiguityError, InvalidAbiEncodingTypeError, InvalidAbiDecodingTypeError, InvalidArrayError, InvalidDefinitionTypeError;
var init_abi = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/abi.js"() {
    init_formatAbiItem2();
    init_size();
    init_base();
    AbiDecodingDataSizeTooSmallError = class extends BaseError2 {
      static {
        __name(this, "AbiDecodingDataSizeTooSmallError");
      }
      data;
      params;
      size;
      constructor({ data, params, size: size2 }) {
        super([`Data size of ${size2} bytes is too small for given parameters.`].join("\n"), {
          metaMessages: [
            `Params: (${formatAbiParams(params, { includeName: true })})`,
            `Data:   ${data} (${size2} bytes)`
          ],
          name: "AbiDecodingDataSizeTooSmallError"
        });
        this.data = data;
        this.params = params;
        this.size = size2;
      }
    };
    AbiDecodingZeroDataError = class extends BaseError2 {
      static {
        __name(this, "AbiDecodingZeroDataError");
      }
      constructor({ cause } = {}) {
        super('Cannot decode zero data ("0x") with ABI parameters.', {
          name: "AbiDecodingZeroDataError",
          cause
        });
      }
    };
    AbiEncodingArrayLengthMismatchError = class extends BaseError2 {
      static {
        __name(this, "AbiEncodingArrayLengthMismatchError");
      }
      constructor({ expectedLength, givenLength, type }) {
        super([
          `ABI encoding array length mismatch for type ${type}.`,
          `Expected length: ${expectedLength}`,
          `Given length: ${givenLength}`
        ].join("\n"), { name: "AbiEncodingArrayLengthMismatchError" });
      }
    };
    AbiEncodingBytesSizeMismatchError = class extends BaseError2 {
      static {
        __name(this, "AbiEncodingBytesSizeMismatchError");
      }
      constructor({ expectedSize, value }) {
        super(`Size of bytes "${value}" (bytes${size(value)}) does not match expected size (bytes${expectedSize}).`, { name: "AbiEncodingBytesSizeMismatchError" });
      }
    };
    AbiEncodingLengthMismatchError = class extends BaseError2 {
      static {
        __name(this, "AbiEncodingLengthMismatchError");
      }
      constructor({ expectedLength, givenLength }) {
        super([
          "ABI encoding params/values length mismatch.",
          `Expected length (params): ${expectedLength}`,
          `Given length (values): ${givenLength}`
        ].join("\n"), { name: "AbiEncodingLengthMismatchError" });
      }
    };
    AbiFunctionNotFoundError = class extends BaseError2 {
      static {
        __name(this, "AbiFunctionNotFoundError");
      }
      constructor(functionName, { docsPath: docsPath3 } = {}) {
        super([
          `Function ${functionName ? `"${functionName}" ` : ""}not found on ABI.`,
          "Make sure you are using the correct ABI and that the function exists on it."
        ].join("\n"), {
          docsPath: docsPath3,
          name: "AbiFunctionNotFoundError"
        });
      }
    };
    AbiFunctionOutputsNotFoundError = class extends BaseError2 {
      static {
        __name(this, "AbiFunctionOutputsNotFoundError");
      }
      constructor(functionName, { docsPath: docsPath3 }) {
        super([
          `Function "${functionName}" does not contain any \`outputs\` on ABI.`,
          "Cannot decode function result without knowing what the parameter types are.",
          "Make sure you are using the correct ABI and that the function exists on it."
        ].join("\n"), {
          docsPath: docsPath3,
          name: "AbiFunctionOutputsNotFoundError"
        });
      }
    };
    AbiFunctionSignatureNotFoundError = class extends BaseError2 {
      static {
        __name(this, "AbiFunctionSignatureNotFoundError");
      }
      constructor(signature, { docsPath: docsPath3 }) {
        super([
          `Encoded function signature "${signature}" not found on ABI.`,
          "Make sure you are using the correct ABI and that the function exists on it.",
          `You can look up the signature here: https://4byte.sourcify.dev/?q=${signature}.`
        ].join("\n"), {
          docsPath: docsPath3,
          name: "AbiFunctionSignatureNotFoundError"
        });
      }
    };
    AbiItemAmbiguityError = class extends BaseError2 {
      static {
        __name(this, "AbiItemAmbiguityError");
      }
      constructor(x, y) {
        super("Found ambiguous types in overloaded ABI items.", {
          metaMessages: [
            `\`${x.type}\` in \`${formatAbiItem2(x.abiItem)}\`, and`,
            `\`${y.type}\` in \`${formatAbiItem2(y.abiItem)}\``,
            "",
            "These types encode differently and cannot be distinguished at runtime.",
            "Remove one of the ambiguous items in the ABI."
          ],
          name: "AbiItemAmbiguityError"
        });
      }
    };
    InvalidAbiEncodingTypeError = class extends BaseError2 {
      static {
        __name(this, "InvalidAbiEncodingTypeError");
      }
      constructor(type, { docsPath: docsPath3 }) {
        super([
          `Type "${type}" is not a valid encoding type.`,
          "Please provide a valid ABI type."
        ].join("\n"), { docsPath: docsPath3, name: "InvalidAbiEncodingTypeError" });
      }
    };
    InvalidAbiDecodingTypeError = class extends BaseError2 {
      static {
        __name(this, "InvalidAbiDecodingTypeError");
      }
      constructor(type, { docsPath: docsPath3 }) {
        super([
          `Type "${type}" is not a valid decoding type.`,
          "Please provide a valid ABI type."
        ].join("\n"), { docsPath: docsPath3, name: "InvalidAbiDecodingTypeError" });
      }
    };
    InvalidArrayError = class extends BaseError2 {
      static {
        __name(this, "InvalidArrayError");
      }
      constructor(value) {
        super([`Value "${value}" is not a valid array.`].join("\n"), {
          name: "InvalidArrayError"
        });
      }
    };
    InvalidDefinitionTypeError = class extends BaseError2 {
      static {
        __name(this, "InvalidDefinitionTypeError");
      }
      constructor(type) {
        super([
          `"${type}" is not a valid definition type.`,
          'Valid types: "function", "event", "error"'
        ].join("\n"), { name: "InvalidDefinitionTypeError" });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/isHex.js
function isHex(value, { even = false, strict = true } = {}) {
  if (!value)
    return false;
  if (typeof value !== "string")
    return false;
  if (even && value.length % 2 !== 0)
    return false;
  return strict ? /^0x[0-9a-fA-F]*$/.test(value) : value.startsWith("0x");
}
var init_isHex = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/isHex.js"() {
    __name(isHex, "isHex");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/data.js
var SliceOffsetOutOfBoundsError, SizeExceedsPaddingSizeError;
var init_data = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/data.js"() {
    init_base();
    SliceOffsetOutOfBoundsError = class extends BaseError2 {
      static {
        __name(this, "SliceOffsetOutOfBoundsError");
      }
      constructor({ offset, position, size: size2 }) {
        super(`Slice ${position === "start" ? "starting" : "ending"} at offset "${offset}" is out-of-bounds (size: ${size2}).`, { name: "SliceOffsetOutOfBoundsError" });
      }
    };
    SizeExceedsPaddingSizeError = class extends BaseError2 {
      static {
        __name(this, "SizeExceedsPaddingSizeError");
      }
      constructor({ size: size2, targetSize, type }) {
        super(`${type.charAt(0).toUpperCase()}${type.slice(1).toLowerCase()} size (${size2}) exceeds padding size (${targetSize}).`, { name: "SizeExceedsPaddingSizeError" });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/pad.js
function pad(hexOrBytes, { dir, size: size2 = 32 } = {}) {
  if (typeof hexOrBytes === "string")
    return padHex(hexOrBytes, { dir, size: size2 });
  return padBytes(hexOrBytes, { dir, size: size2 });
}
function padHex(hex_, { dir, size: size2 = 32 } = {}) {
  if (size2 === null)
    return hex_;
  const hex = hex_.startsWith("0x") ? hex_.slice(2) : hex_.replace("0x", "");
  if (hex.length > size2 * 2)
    throw new SizeExceedsPaddingSizeError({
      size: Math.ceil(hex.length / 2),
      targetSize: size2,
      type: "hex"
    });
  return `0x${hex[dir === "right" ? "padEnd" : "padStart"](size2 * 2, "0")}`;
}
function padBytes(bytes, { dir, size: size2 = 32 } = {}) {
  if (size2 === null)
    return bytes;
  if (bytes.length > size2)
    throw new SizeExceedsPaddingSizeError({
      size: bytes.length,
      targetSize: size2,
      type: "bytes"
    });
  const paddedBytes = new Uint8Array(size2);
  if (Number.isSafeInteger(size2)) {
    if (bytes.length > 0)
      paddedBytes.set(bytes, dir === "right" ? 0 : size2 - bytes.length);
    return paddedBytes;
  }
  for (let i = 0; i < size2; i++) {
    const padEnd = dir === "right";
    paddedBytes[padEnd ? i : size2 - i - 1] = bytes[padEnd ? i : bytes.length - i - 1];
  }
  return paddedBytes;
}
var init_pad = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/pad.js"() {
    init_data();
    __name(pad, "pad");
    __name(padHex, "padHex");
    __name(padBytes, "padBytes");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/encoding.js
var IntegerOutOfRangeError, InvalidBytesBooleanError, SizeOverflowError;
var init_encoding = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/encoding.js"() {
    init_base();
    IntegerOutOfRangeError = class extends BaseError2 {
      static {
        __name(this, "IntegerOutOfRangeError");
      }
      constructor({ max, min, signed, size: size2, value }) {
        super(`Number "${value}" is not in safe ${size2 ? `${size2 * 8}-bit ${signed ? "signed" : "unsigned"} ` : ""}integer range ${max ? `(${min} to ${max})` : `(above ${min})`}`, { name: "IntegerOutOfRangeError" });
      }
    };
    InvalidBytesBooleanError = class extends BaseError2 {
      static {
        __name(this, "InvalidBytesBooleanError");
      }
      constructor(bytes) {
        super(`Bytes value "${bytes}" is not a valid boolean. The bytes array must contain a single byte of either a 0 or 1 value.`, {
          name: "InvalidBytesBooleanError"
        });
      }
    };
    SizeOverflowError = class extends BaseError2 {
      static {
        __name(this, "SizeOverflowError");
      }
      constructor({ givenSize, maxSize }) {
        super(`Size cannot exceed ${maxSize} bytes. Given size: ${givenSize} bytes.`, { name: "SizeOverflowError" });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/trim.js
function trim(hexOrBytes, { dir = "left" } = {}) {
  if (typeof hexOrBytes === "string") {
    let data2 = hexOrBytes.startsWith("0x") ? hexOrBytes.slice(2) : hexOrBytes.replace("0x", "");
    let count2 = 0;
    if (dir === "left") {
      while (count2 < data2.length - 1 && data2.charCodeAt(count2) === 48)
        count2++;
      data2 = data2.slice(count2);
    } else {
      while (count2 < data2.length - 2 && data2.charCodeAt(data2.length - count2 - 1) === 48 && data2.charCodeAt(data2.length - count2 - 2) === 48)
        count2 += 2;
      data2 = data2.slice(0, data2.length - count2);
    }
    if (data2.length === 1 && dir === "right")
      data2 = `${data2}0`;
    return `0x${data2.length % 2 === 1 ? `0${data2}` : data2}`;
  }
  const data = hexOrBytes;
  let count = 0;
  if (dir === "left") {
    while (count < data.length - 1 && data[count] === 0)
      count++;
    return data.slice(count);
  }
  while (count < data.length - 1 && data[data.length - count - 1] === 0)
    count++;
  return data.slice(0, data.length - count);
}
var init_trim = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/trim.js"() {
    __name(trim, "trim");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/fromHex.js
function assertSize(hexOrBytes, { size: size2 }) {
  if (size(hexOrBytes) > size2)
    throw new SizeOverflowError({
      givenSize: size(hexOrBytes),
      maxSize: size2
    });
}
function hexToBigInt(hex, opts = {}) {
  const { signed } = opts;
  if (opts.size)
    assertSize(hex, { size: opts.size });
  const value = BigInt(hex);
  if (!signed)
    return value;
  const size2 = Math.ceil((hex.length - 2) / 2);
  const max = (1n << BigInt(size2) * 8n - 1n) - 1n;
  if (value <= max)
    return value;
  if (typeof hex === "string" && hex.startsWith("0x"))
    return BigInt.asIntN(size2 * 8, value);
  return value - BigInt(`0x${"f".padStart(size2 * 2, "f")}`) - 1n;
}
function hexToNumber(hex, opts = {}) {
  const { signed, size: size2 } = opts;
  if (!signed && !size2 && typeof hex === "string" && hex.startsWith("0x")) {
    const number2 = Number(hex);
    if (Number.isSafeInteger(number2))
      return number2;
  }
  const value = hexToBigInt(hex, opts);
  const number = Number(value);
  if (!Number.isSafeInteger(number))
    throw new IntegerOutOfRangeError({
      max: `${Number.MAX_SAFE_INTEGER}`,
      min: `${Number.MIN_SAFE_INTEGER}`,
      signed,
      size: size2,
      value: `${value}n`
    });
  return number;
}
var init_fromHex = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/fromHex.js"() {
    init_encoding();
    init_size();
    __name(assertSize, "assertSize");
    __name(hexToBigInt, "hexToBigInt");
    __name(hexToNumber, "hexToNumber");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/toHex.js
function toHex(value, opts = {}) {
  if (typeof value === "number" || typeof value === "bigint")
    return numberToHex(value, opts);
  if (typeof value === "string") {
    return stringToHex(value, opts);
  }
  if (typeof value === "boolean")
    return boolToHex(value, opts);
  return bytesToHex(value, opts);
}
function boolToHex(value, opts = {}) {
  const hex = `0x${Number(value)}`;
  if (typeof opts.size === "number") {
    assertSize(hex, { size: opts.size });
    return pad(hex, { size: opts.size });
  }
  return hex;
}
function bytesToHex(value, opts = {}) {
  let string = "";
  if (nativeToHex && value instanceof Uint8Array && value.length > 0)
    string = nativeToHex.call(value);
  else
    for (let i = 0; i < value.length; i++) {
      string += hexes[value[i]];
    }
  const hex = `0x${string}`;
  if (typeof opts.size === "number") {
    assertSize(hex, { size: opts.size });
    return pad(hex, { dir: "right", size: opts.size });
  }
  return hex;
}
function numberToHex(value_, opts = {}) {
  const { signed, size: size2 } = opts;
  if (!signed && (typeof value_ === "bigint" ? value_ >= 0n : Number.isSafeInteger(value_) && value_ >= 0)) {
    const hex2 = value_.toString(16);
    if (!size2)
      return `0x${hex2}`;
    if (Number.isSafeInteger(size2) && size2 > 0 && hex2.length <= size2 * 2)
      return `0x${hex2.padStart(size2 * 2, "0")}`;
  }
  const value = BigInt(value_);
  let maxValue;
  if (size2) {
    if (signed)
      maxValue = (1n << BigInt(size2) * 8n - 1n) - 1n;
    else
      maxValue = 2n ** (BigInt(size2) * 8n) - 1n;
  } else if (typeof value_ === "number") {
    maxValue = BigInt(Number.MAX_SAFE_INTEGER);
  }
  const minValue = typeof maxValue === "bigint" && signed ? -maxValue - 1n : 0;
  if (maxValue && value > maxValue || value < minValue) {
    const suffix = typeof value_ === "bigint" ? "n" : "";
    throw new IntegerOutOfRangeError({
      max: maxValue ? `${maxValue}${suffix}` : void 0,
      min: `${minValue}${suffix}`,
      signed,
      size: size2,
      value: `${value_}${suffix}`
    });
  }
  const hex = `0x${(signed && value < 0 ? (1n << BigInt(size2 * 8)) + BigInt(value) : value).toString(16)}`;
  if (size2)
    return pad(hex, { size: size2 });
  return hex;
}
function stringToHex(value_, opts = {}) {
  return bytesToHex(stringToBytes(value_), opts);
}
var hexes, nativeToHex;
var init_toHex = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/toHex.js"() {
    init_encoding();
    init_pad();
    init_fromHex();
    init_toBytes();
    hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_v, i) => i.toString(16).padStart(2, "0"));
    nativeToHex = /* @__PURE__ */ (() => Uint8Array.prototype.toHex)();
    __name(toHex, "toHex");
    __name(boolToHex, "boolToHex");
    __name(bytesToHex, "bytesToHex");
    __name(numberToHex, "numberToHex");
    __name(stringToHex, "stringToHex");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/toBytes.js
function toBytes(value, opts = {}) {
  if (typeof value === "number" || typeof value === "bigint")
    return numberToBytes(value, opts);
  if (typeof value === "boolean")
    return boolToBytes(value, opts);
  if (!opts.size && typeof value === "string" && value.startsWith("0x")) {
    const bytes = decodeHex(value);
    if (bytes)
      return bytes;
  }
  if (isHex(value))
    return hexToBytes(value, opts);
  return stringToBytes(value, opts);
}
function boolToBytes(value, opts = {}) {
  const bytes = new Uint8Array(1);
  bytes[0] = Number(value);
  if (typeof opts.size === "number") {
    assertSize(bytes, { size: opts.size });
    return pad(bytes, { size: opts.size });
  }
  return bytes;
}
function decodeHex(hex, size2) {
  const odd = hex.length & 1;
  const length = hex.length - 1 >> 1;
  const bytes = new Uint8Array(size2 || length);
  let i = 0;
  let j = 2;
  if (odd) {
    const code = hex.charCodeAt(j++);
    const nibble = code < 128 ? nibbles[code] : -1;
    if (nibble < 0)
      return void 0;
    bytes[i++] = nibble;
  }
  for (; i < length; i++) {
    const a = hex.charCodeAt(j++);
    const b = hex.charCodeAt(j++);
    const high = a < 128 ? nibbles[a] : -1;
    const low = b < 128 ? nibbles[b] : -1;
    if ((high | low) < 0)
      return void 0;
    bytes[i] = high << 4 | low;
  }
  return bytes;
}
function charCodeToBase16(char) {
  if (char >= charCodeMap.zero && char <= charCodeMap.nine)
    return char - charCodeMap.zero;
  if (char >= charCodeMap.A && char <= charCodeMap.F)
    return char - (charCodeMap.A - 10);
  if (char >= charCodeMap.a && char <= charCodeMap.f)
    return char - (charCodeMap.a - 10);
  return void 0;
}
function hexToBytes(hex, opts = {}) {
  const size2 = opts.size;
  if (typeof hex === "string" && hex.length >= 2 && (!size2 || Number.isSafeInteger(size2) && size2 > 0)) {
    if (size2)
      assertSize(hex, { size: size2 });
    const bytes2 = decodeHex(hex, size2);
    if (bytes2)
      return bytes2;
  }
  let hexString = hex.slice(2);
  if (hexString.length % 2)
    hexString = `0${hexString}`;
  if (opts.size) {
    assertSize(hex, { size: opts.size });
    hexString = hexString.padEnd(opts.size * 2, "0");
  }
  const length = hexString.length / 2;
  const bytes = new Uint8Array(length);
  for (let index = 0, j = 0; index < length; index++) {
    const nibbleLeft = charCodeToBase16(hexString.charCodeAt(j++));
    const nibbleRight = charCodeToBase16(hexString.charCodeAt(j++));
    if (nibbleLeft === void 0 || nibbleRight === void 0) {
      throw new BaseError2(`Invalid byte sequence ("${hexString[j - 2]}${hexString[j - 1]}" in "${hexString}").`);
    }
    bytes[index] = nibbleLeft * 16 + nibbleRight;
  }
  return bytes;
}
function numberToBytes(value, opts) {
  const hex = numberToHex(value, opts);
  return hexToBytes(hex);
}
function stringToBytes(value, opts = {}) {
  const bytes = (() => {
    if (typeof value === "string" && value.length <= 64) {
      const bytes2 = new Uint8Array(value.length);
      let i = 0;
      for (; i < value.length; i++) {
        const code = value.charCodeAt(i);
        if (code > 127)
          break;
        bytes2[i] = code;
      }
      if (i === value.length)
        return bytes2;
    }
    return encoder.encode(value);
  })();
  if (typeof opts.size === "number") {
    assertSize(bytes, { size: opts.size });
    return pad(bytes, { dir: "right", size: opts.size });
  }
  return bytes;
}
var encoder, nibbles, charCodeMap;
var init_toBytes = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/toBytes.js"() {
    init_base();
    init_isHex();
    init_pad();
    init_fromHex();
    init_toHex();
    encoder = /* @__PURE__ */ new TextEncoder();
    __name(toBytes, "toBytes");
    __name(boolToBytes, "boolToBytes");
    nibbles = /* @__PURE__ */ (() => {
      const table = new Int8Array(128).fill(-1);
      for (let i = 0; i < 10; i++)
        table[48 + i] = i;
      for (let i = 0; i < 6; i++)
        table[65 + i] = table[97 + i] = 10 + i;
      return table;
    })();
    __name(decodeHex, "decodeHex");
    charCodeMap = {
      zero: 48,
      nine: 57,
      A: 65,
      F: 70,
      a: 97,
      f: 102
    };
    __name(charCodeToBase16, "charCodeToBase16");
    __name(hexToBytes, "hexToBytes");
    __name(numberToBytes, "numberToBytes");
    __name(stringToBytes, "stringToBytes");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/@noble/hashes/esm/_u64.js
function fromBig(n, le = false) {
  if (le)
    return { h: Number(n & U32_MASK64), l: Number(n >> _32n & U32_MASK64) };
  return { h: Number(n >> _32n & U32_MASK64) | 0, l: Number(n & U32_MASK64) | 0 };
}
function split(lst, le = false) {
  const len = lst.length;
  let Ah = new Uint32Array(len);
  let Al = new Uint32Array(len);
  for (let i = 0; i < len; i++) {
    const { h, l } = fromBig(lst[i], le);
    [Ah[i], Al[i]] = [h, l];
  }
  return [Ah, Al];
}
var U32_MASK64, _32n, rotlSH, rotlSL, rotlBH, rotlBL;
var init_u64 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/@noble/hashes/esm/_u64.js"() {
    U32_MASK64 = /* @__PURE__ */ BigInt(2 ** 32 - 1);
    _32n = /* @__PURE__ */ BigInt(32);
    __name(fromBig, "fromBig");
    __name(split, "split");
    rotlSH = /* @__PURE__ */ __name((h, l, s) => h << s | l >>> 32 - s, "rotlSH");
    rotlSL = /* @__PURE__ */ __name((h, l, s) => l << s | h >>> 32 - s, "rotlSL");
    rotlBH = /* @__PURE__ */ __name((h, l, s) => l << s - 32 | h >>> 64 - s, "rotlBH");
    rotlBL = /* @__PURE__ */ __name((h, l, s) => h << s - 32 | l >>> 64 - s, "rotlBL");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/@noble/hashes/esm/utils.js
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
}
function anumber(n) {
  if (!Number.isSafeInteger(n) || n < 0)
    throw new Error("positive integer expected, got " + n);
}
function abytes(b, ...lengths) {
  if (!isBytes(b))
    throw new Error("Uint8Array expected");
  if (lengths.length > 0 && !lengths.includes(b.length))
    throw new Error("Uint8Array expected of length " + lengths + ", got length=" + b.length);
}
function aexists(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("Hash instance has been destroyed");
  if (checkFinished && instance.finished)
    throw new Error("Hash#digest() has already been called");
}
function aoutput(out, instance) {
  abytes(out);
  const min = instance.outputLen;
  if (out.length < min) {
    throw new Error("digestInto() expects output buffer of length at least " + min);
  }
}
function u32(arr) {
  return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function byteSwap(word2) {
  return word2 << 24 & 4278190080 | word2 << 8 & 16711680 | word2 >>> 8 & 65280 | word2 >>> 24 & 255;
}
function byteSwap32(arr) {
  for (let i = 0; i < arr.length; i++) {
    arr[i] = byteSwap(arr[i]);
  }
  return arr;
}
function utf8ToBytes(str) {
  if (typeof str !== "string")
    throw new Error("string expected");
  return new Uint8Array(new TextEncoder().encode(str));
}
function toBytes2(data) {
  if (typeof data === "string")
    data = utf8ToBytes(data);
  abytes(data);
  return data;
}
function createHasher(hashCons) {
  const hashC = /* @__PURE__ */ __name((msg) => hashCons().update(toBytes2(msg)).digest(), "hashC");
  const tmp = hashCons();
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.create = () => hashCons();
  return hashC;
}
var isLE, swap32IfBE, Hash;
var init_utils2 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/@noble/hashes/esm/utils.js"() {
    __name(isBytes, "isBytes");
    __name(anumber, "anumber");
    __name(abytes, "abytes");
    __name(aexists, "aexists");
    __name(aoutput, "aoutput");
    __name(u32, "u32");
    __name(clean, "clean");
    isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
    __name(byteSwap, "byteSwap");
    __name(byteSwap32, "byteSwap32");
    swap32IfBE = isLE ? (u) => u : byteSwap32;
    __name(utf8ToBytes, "utf8ToBytes");
    __name(toBytes2, "toBytes");
    Hash = class {
      static {
        __name(this, "Hash");
      }
    };
    __name(createHasher, "createHasher");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/@noble/hashes/esm/sha3.js
function keccakP(s, rounds = 24) {
  const B = new Uint32Array(5 * 2);
  for (let round = 24 - rounds; round < 24; round++) {
    for (let x = 0; x < 10; x++)
      B[x] = s[x] ^ s[x + 10] ^ s[x + 20] ^ s[x + 30] ^ s[x + 40];
    for (let x = 0; x < 10; x += 2) {
      const idx1 = (x + 8) % 10;
      const idx0 = (x + 2) % 10;
      const B0 = B[idx0];
      const B1 = B[idx0 + 1];
      const Th = rotlH(B0, B1, 1) ^ B[idx1];
      const Tl = rotlL(B0, B1, 1) ^ B[idx1 + 1];
      for (let y = 0; y < 50; y += 10) {
        s[x + y] ^= Th;
        s[x + y + 1] ^= Tl;
      }
    }
    let curH = s[2];
    let curL = s[3];
    for (let t = 0; t < 24; t++) {
      const shift = SHA3_ROTL[t];
      const Th = rotlH(curH, curL, shift);
      const Tl = rotlL(curH, curL, shift);
      const PI = SHA3_PI[t];
      curH = s[PI];
      curL = s[PI + 1];
      s[PI] = Th;
      s[PI + 1] = Tl;
    }
    for (let y = 0; y < 50; y += 10) {
      for (let x = 0; x < 10; x++)
        B[x] = s[y + x];
      for (let x = 0; x < 10; x++)
        s[y + x] ^= ~B[(x + 2) % 10] & B[(x + 4) % 10];
    }
    s[0] ^= SHA3_IOTA_H[round];
    s[1] ^= SHA3_IOTA_L[round];
  }
  clean(B);
}
var _0n, _1n, _2n, _7n, _256n, _0x71n, SHA3_PI, SHA3_ROTL, _SHA3_IOTA, IOTAS, SHA3_IOTA_H, SHA3_IOTA_L, rotlH, rotlL, Keccak, gen, keccak_256;
var init_sha3 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/@noble/hashes/esm/sha3.js"() {
    init_u64();
    init_utils2();
    _0n = BigInt(0);
    _1n = BigInt(1);
    _2n = BigInt(2);
    _7n = BigInt(7);
    _256n = BigInt(256);
    _0x71n = BigInt(113);
    SHA3_PI = [];
    SHA3_ROTL = [];
    _SHA3_IOTA = [];
    for (let round = 0, R2 = _1n, x = 1, y = 0; round < 24; round++) {
      [x, y] = [y, (2 * x + 3 * y) % 5];
      SHA3_PI.push(2 * (5 * y + x));
      SHA3_ROTL.push((round + 1) * (round + 2) / 2 % 64);
      let t = _0n;
      for (let j = 0; j < 7; j++) {
        R2 = (R2 << _1n ^ (R2 >> _7n) * _0x71n) % _256n;
        if (R2 & _2n)
          t ^= _1n << (_1n << /* @__PURE__ */ BigInt(j)) - _1n;
      }
      _SHA3_IOTA.push(t);
    }
    IOTAS = split(_SHA3_IOTA, true);
    SHA3_IOTA_H = IOTAS[0];
    SHA3_IOTA_L = IOTAS[1];
    rotlH = /* @__PURE__ */ __name((h, l, s) => s > 32 ? rotlBH(h, l, s) : rotlSH(h, l, s), "rotlH");
    rotlL = /* @__PURE__ */ __name((h, l, s) => s > 32 ? rotlBL(h, l, s) : rotlSL(h, l, s), "rotlL");
    __name(keccakP, "keccakP");
    Keccak = class _Keccak extends Hash {
      static {
        __name(this, "Keccak");
      }
      // NOTE: we accept arguments in bytes instead of bits here.
      constructor(blockLen, suffix, outputLen, enableXOF = false, rounds = 24) {
        super();
        this.pos = 0;
        this.posOut = 0;
        this.finished = false;
        this.destroyed = false;
        this.enableXOF = false;
        this.blockLen = blockLen;
        this.suffix = suffix;
        this.outputLen = outputLen;
        this.enableXOF = enableXOF;
        this.rounds = rounds;
        anumber(outputLen);
        if (!(0 < blockLen && blockLen < 200))
          throw new Error("only keccak-f1600 function is supported");
        this.state = new Uint8Array(200);
        this.state32 = u32(this.state);
      }
      clone() {
        return this._cloneInto();
      }
      keccak() {
        swap32IfBE(this.state32);
        keccakP(this.state32, this.rounds);
        swap32IfBE(this.state32);
        this.posOut = 0;
        this.pos = 0;
      }
      update(data) {
        aexists(this);
        data = toBytes2(data);
        abytes(data);
        const { blockLen, state } = this;
        const len = data.length;
        for (let pos = 0; pos < len; ) {
          const take = Math.min(blockLen - this.pos, len - pos);
          for (let i = 0; i < take; i++)
            state[this.pos++] ^= data[pos++];
          if (this.pos === blockLen)
            this.keccak();
        }
        return this;
      }
      finish() {
        if (this.finished)
          return;
        this.finished = true;
        const { state, suffix, pos, blockLen } = this;
        state[pos] ^= suffix;
        if ((suffix & 128) !== 0 && pos === blockLen - 1)
          this.keccak();
        state[blockLen - 1] ^= 128;
        this.keccak();
      }
      writeInto(out) {
        aexists(this, false);
        abytes(out);
        this.finish();
        const bufferOut = this.state;
        const { blockLen } = this;
        for (let pos = 0, len = out.length; pos < len; ) {
          if (this.posOut >= blockLen)
            this.keccak();
          const take = Math.min(blockLen - this.posOut, len - pos);
          out.set(bufferOut.subarray(this.posOut, this.posOut + take), pos);
          this.posOut += take;
          pos += take;
        }
        return out;
      }
      xofInto(out) {
        if (!this.enableXOF)
          throw new Error("XOF is not possible for this instance");
        return this.writeInto(out);
      }
      xof(bytes) {
        anumber(bytes);
        return this.xofInto(new Uint8Array(bytes));
      }
      digestInto(out) {
        aoutput(out, this);
        if (this.finished)
          throw new Error("digest() was already called");
        this.writeInto(out);
        this.destroy();
        return out;
      }
      digest() {
        return this.digestInto(new Uint8Array(this.outputLen));
      }
      destroy() {
        this.destroyed = true;
        clean(this.state);
      }
      _cloneInto(to) {
        const { blockLen, suffix, outputLen, rounds, enableXOF } = this;
        to || (to = new _Keccak(blockLen, suffix, outputLen, enableXOF, rounds));
        to.state32.set(this.state32);
        to.pos = this.pos;
        to.posOut = this.posOut;
        to.finished = this.finished;
        to.rounds = rounds;
        to.suffix = suffix;
        to.outputLen = outputLen;
        to.enableXOF = enableXOF;
        to.destroyed = this.destroyed;
        return to;
      }
    };
    gen = /* @__PURE__ */ __name((suffix, blockLen, outputLen) => createHasher(() => new Keccak(blockLen, suffix, outputLen)), "gen");
    keccak_256 = /* @__PURE__ */ (() => gen(1, 136, 256 / 8))();
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/keccak256.js
function keccak256(value, to_) {
  const to = to_ || "hex";
  const bytes = keccak_256(isHex(value, { strict: false }) ? toBytes(value) : value);
  if (to === "bytes")
    return bytes;
  return toHex(bytes);
}
var init_keccak256 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/keccak256.js"() {
    init_sha3();
    init_isHex();
    init_toBytes();
    init_toHex();
    __name(keccak256, "keccak256");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/lru.js
var LruMap;
var init_lru = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/lru.js"() {
    LruMap = class extends Map {
      static {
        __name(this, "LruMap");
      }
      maxSize;
      constructor(size2) {
        super();
        this.maxSize = size2;
      }
      get(key) {
        const value = super.get(key);
        if (super.has(key)) {
          super.delete(key);
          super.set(key, value);
        }
        return value;
      }
      set(key, value) {
        if (super.has(key))
          super.delete(key);
        super.set(key, value);
        if (this.maxSize && this.size > this.maxSize) {
          const firstKey = super.keys().next().value;
          if (firstKey !== void 0)
            super.delete(firstKey);
        }
        return this;
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/hashSignature.js
function hashSignature(sig) {
  return hash(sig);
}
var hash;
var init_hashSignature = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/hashSignature.js"() {
    init_toBytes();
    init_keccak256();
    hash = /* @__PURE__ */ __name((value) => keccak256(toBytes(value)), "hash");
    __name(hashSignature, "hashSignature");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/normalizeSignature.js
function normalizeSignature(signature) {
  let active = true;
  let current = "";
  let level = 0;
  let result = "";
  let valid = false;
  for (let i = 0; i < signature.length; i++) {
    const char = signature[i];
    if (char === "(" || char === ")" || char === ",")
      active = true;
    if (char === "(")
      level++;
    if (char === ")")
      level--;
    if (!active)
      continue;
    if (level === 0) {
      if (char === " " && (result === "event" || result === "function" || result === "error" || result === ""))
        result = "";
      else {
        result += char;
        if (char === ")") {
          valid = true;
          break;
        }
      }
      continue;
    }
    if (char === " ") {
      if (!current.endsWith(",") && !current.endsWith("(")) {
        current = "";
        active = false;
      }
      continue;
    }
    result += char;
    current += char;
  }
  if (!valid)
    throw new BaseError2("Unable to normalize signature.");
  return result.replace(/([(,])tuple(?=\()/g, "$1").replace(/[(,]u?int(?=[),[])/g, "$&256");
}
var init_normalizeSignature = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/normalizeSignature.js"() {
    init_base();
    __name(normalizeSignature, "normalizeSignature");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toSignature.js
var toSignature;
var init_toSignature = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toSignature.js"() {
    init_exports();
    init_normalizeSignature();
    toSignature = /* @__PURE__ */ __name((def) => {
      const def_ = (() => {
        if (typeof def === "string")
          return def;
        return formatAbiItem(def);
      })();
      return normalizeSignature(def_);
    }, "toSignature");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toSignatureHash.js
function toSignatureHash(fn) {
  const definition = typeof fn === "string" ? fn : formatAbiItem(fn);
  const cached = signatureHashCache.get(definition);
  if (cached)
    return cached;
  const hash3 = hashSignature(toSignature(definition));
  signatureHashCache.set(definition, hash3);
  return hash3;
}
var signatureHashCache;
var init_toSignatureHash = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toSignatureHash.js"() {
    init_exports();
    init_lru();
    init_hashSignature();
    init_toSignature();
    signatureHashCache = /* @__PURE__ */ new LruMap(8192);
    __name(toSignatureHash, "toSignatureHash");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toEventSelector.js
var toEventSelector;
var init_toEventSelector = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toEventSelector.js"() {
    init_toSignatureHash();
    toEventSelector = toSignatureHash;
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/address.js
var InvalidAddressError;
var init_address = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/address.js"() {
    init_base();
    InvalidAddressError = class extends BaseError2 {
      static {
        __name(this, "InvalidAddressError");
      }
      constructor({ address }) {
        super(`Address "${address}" is invalid.`, {
          metaMessages: [
            "- Address must be a hex value of 20 bytes (40 hex characters).",
            "- Address must match its checksum counterpart."
          ],
          name: "InvalidAddressError"
        });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/address/getAddress.js
function checksumAddress(address_, chainId) {
  const lower4 = address_.toLowerCase();
  const cacheKey = `${lower4}.${chainId}`;
  const cached = checksumAddressCache.get(cacheKey);
  if (cached)
    return cached;
  const hexAddress = chainId ? `${chainId}${lower4}` : lower4.substring(2);
  const hash3 = keccak256(stringToBytes(hexAddress), "bytes");
  const address = (chainId ? hexAddress.substring(`${chainId}0x`.length) : hexAddress).split("");
  for (let i = 0; i < 40; i += 2) {
    if (hash3[i >> 1] >> 4 >= 8 && address[i]) {
      address[i] = address[i].toUpperCase();
    }
    if ((hash3[i >> 1] & 15) >= 8 && address[i + 1]) {
      address[i + 1] = address[i + 1].toUpperCase();
    }
  }
  const result = `0x${address.join("")}`;
  checksumAddressCache.set(cacheKey, result);
  return result;
}
var checksumAddressCache;
var init_getAddress = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/address/getAddress.js"() {
    init_toBytes();
    init_keccak256();
    init_lru();
    checksumAddressCache = /* @__PURE__ */ new LruMap(8192);
    __name(checksumAddress, "checksumAddress");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/address/isAddress.js
function isAddress(address, options) {
  const { strict = true } = options ?? {};
  if (!addressRegex.test(address))
    return false;
  if (!strict || address.toLowerCase() === address)
    return true;
  let result = isAddressCache.get(address);
  if (result === void 0) {
    result = checksumAddress(address) === address;
    isAddressCache.set(address, result);
  }
  return result;
}
var addressRegex, isAddressCache;
var init_isAddress = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/address/isAddress.js"() {
    init_lru();
    init_getAddress();
    addressRegex = /^0x[a-fA-F0-9]{40}$/;
    isAddressCache = /* @__PURE__ */ new LruMap(8192);
    __name(isAddress, "isAddress");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/concat.js
function concatHex(values) {
  let result = "";
  for (const value of values)
    result += value.startsWith("0x") ? value.slice(2) : value.replace("0x", "");
  return `0x${result}`;
}
var init_concat = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/concat.js"() {
    __name(concatHex, "concatHex");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/regex.js
var bytesRegex2, integerRegex2;
var init_regex2 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/regex.js"() {
    bytesRegex2 = /^bytes([1-9]|1[0-9]|2[0-9]|3[0-2])?$/;
    integerRegex2 = /^(u?int)(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?$/;
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/encodeAbiParameters.js
function encodeAbiParameters(params, values) {
  if (params.length !== values.length)
    throw new AbiEncodingLengthMismatchError({
      expectedLength: params.length,
      givenLength: values.length
    });
  const compiled = new Array(params.length);
  const parts = new Array(params.length);
  for (let i = 0; i < params.length; i++) {
    compiled[i] = compile(params[i]);
    parts[i] = encode(compiled[i], values[i]);
  }
  return ["0x", encodeParts(compiled, parts)].join("");
}
function compile(param) {
  const compiled = {
    child: void 0,
    components: void 0,
    dynamic: false,
    kind: "other",
    length: null,
    max: 0n,
    min: 0n,
    param,
    signed: false,
    size: 0
  };
  if (typeof param !== "object" || param === null)
    return compiled;
  const { type } = param;
  if (typeof type !== "string")
    return compiled;
  const arrayComponents = getArrayComponents(type);
  if (arrayComponents) {
    const [length, innerType] = arrayComponents;
    const child = compile({ ...param, type: innerType });
    compiled.kind = "array";
    compiled.length = length;
    compiled.child = child;
    compiled.dynamic = length === null || child.dynamic;
    return compiled;
  }
  if (type === "tuple") {
    const { components } = param;
    if (components === void 0 || components === null)
      return compiled;
    compiled.kind = "tuple";
    compiled.components = Array.from({ length: components.length }, (_, i) => compile(components[i]));
    compiled.dynamic = compiled.components.some(({ dynamic }) => dynamic);
    return compiled;
  }
  if (type === "address")
    compiled.kind = "address";
  else if (type === "bool")
    compiled.kind = "bool";
  else if (type.startsWith("uint") || type.startsWith("int")) {
    const signed = type.startsWith("int");
    const [, , size2 = "256"] = integerRegex2.exec(type) ?? [];
    const key = signed ? `i${size2}` : size2;
    let bounds = integerBounds.get(key);
    if (!bounds) {
      const max = 2n ** (BigInt(size2) - (signed ? 1n : 0n)) - 1n;
      bounds = [signed ? -max - 1n : 0n, max];
      integerBounds.set(key, bounds);
    }
    compiled.kind = "number";
    compiled.signed = signed;
    compiled.size = Number(size2);
    compiled.min = bounds[0];
    compiled.max = bounds[1];
  } else if (type.startsWith("bytes")) {
    compiled.kind = "bytes";
    compiled.size = bytesRegex2.test(type) ? Number(type.slice(5)) : -1;
    compiled.dynamic = !type.split("bytes")[1];
  } else if (type === "string") {
    compiled.kind = "string";
    compiled.dynamic = true;
  }
  return compiled;
}
function encode(compiled, value) {
  const { kind, param } = compiled;
  if (kind === "array")
    return encodeArrayValue(compiled, value);
  if (kind === "tuple")
    return encodeTupleValue(compiled, value);
  if (kind === "address") {
    if (!isAddress(value))
      throw new InvalidAddressError({ address: value });
    return `000000000000000000000000${value.toLowerCase().slice(2)}`;
  }
  if (kind === "bool") {
    if (typeof value !== "boolean")
      throw new BaseError2(`Invalid boolean value: "${value}" (type: ${typeof value}). Expected: \`true\` or \`false\`.`);
    return value ? `${zeros.slice(1)}1` : zeros;
  }
  if (kind === "bytes") {
    const { size: size2 } = compiled;
    if (typeof value === "string" && value.length % 2 === 0 && value.startsWith("0x") && value.indexOf("0x", 2) === -1) {
      const data = value.slice(2);
      const length = data.length / 2;
      if (size2 === 0)
        return word(length) + data.padEnd(Math.ceil(length / 32) * 64, "0");
      if (length === size2)
        return data.padEnd(64, "0");
    }
    return encodeBytes(value, { param }).encoded.slice(2);
  }
  if (kind === "number") {
    const { max, min, signed, size: size2 } = compiled;
    if (value > max || value < min)
      throw new IntegerOutOfRangeError({
        max: max.toString(),
        min: min.toString(),
        signed,
        size: size2 / 8,
        value: value.toString()
      });
    if (typeof value !== "bigint" && !(typeof value === "number" && Number.isSafeInteger(value)))
      return numberToHex(value, { size: 32, signed }).slice(2);
    const hex = (value < 0 ? (1n << 256n) + BigInt(value) : value).toString(16);
    return zeros.slice(hex.length) + hex;
  }
  if (kind === "string") {
    const data = stringToHex(value).slice(2);
    const remainder = data.length % 64;
    return word(data.length / 2) + data + (remainder ? zeros.slice(remainder) : "");
  }
  const type = param.type;
  getArrayComponents(type);
  if (type === "tuple")
    param.components.length;
  throw new InvalidAbiEncodingTypeError(type, {
    docsPath: "/docs/contract/encodeAbiParameters"
  });
}
function encodeArrayValue(compiled, value) {
  const { length } = compiled;
  const child = compiled.child;
  if (!Array.isArray(value))
    throw new InvalidArrayError(value);
  if (length !== null && value.length !== length)
    throw new AbiEncodingArrayLengthMismatchError({
      expectedLength: length,
      givenLength: value.length,
      type: `${child.param.type}[${length}]`
    });
  const dynamicChild = value.length === 0 ? isDynamicType(child.param) : child.dynamic;
  let data = "";
  if (dynamicChild) {
    let head = "";
    let offset = value.length * 32;
    for (let i = 0; i < value.length; i++) {
      const part = encode(child, value[i]);
      head += word(offset);
      data += part;
      offset += Math.ceil(part.length / 2);
    }
    data = head + data;
  } else
    for (let i = 0; i < value.length; i++)
      data += encode(child, value[i]);
  if (length === null)
    return word(value.length) + data;
  return data;
}
function encodeTupleValue(compiled, value) {
  const components = compiled.components;
  const isArray = Array.isArray(value);
  const parts = new Array(components.length);
  for (let i = 0; i < components.length; i++) {
    const component = components[i];
    parts[i] = encode(component, value[isArray ? i : component.param.name]);
  }
  if (compiled.dynamic)
    return encodeParts(components, parts);
  let data = "";
  for (let i = 0; i < parts.length; i++)
    data += parts[i];
  return data;
}
function encodeParts(compiled, parts) {
  let offset = 0;
  for (let i = 0; i < parts.length; i++)
    offset += compiled[i].dynamic ? 32 : Math.ceil(parts[i].length / 2);
  let head = "";
  let tail = "";
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (compiled[i].dynamic) {
      head += word(offset);
      tail += part;
      offset += Math.ceil(part.length / 2);
    } else
      head += part;
  }
  return head + tail;
}
function word(value) {
  const hex = value.toString(16);
  return zeros.slice(hex.length) + hex;
}
function encodeBytes(value, { param }) {
  const [, paramSize] = param.type.split("bytes");
  const hex = value.length % 2 ? `0x0${value.slice(2)}` : value;
  const bytesSize = size(hex);
  if (!paramSize) {
    let value_ = hex;
    if (bytesSize % 32 !== 0)
      value_ = padHex(value_, {
        dir: "right",
        size: Math.ceil(bytesSize / 32) * 32
      });
    return {
      dynamic: true,
      encoded: concatHex([
        padHex(numberToHex(bytesSize, { size: 32 })),
        value_
      ])
    };
  }
  if (bytesSize !== Number.parseInt(paramSize, 10))
    throw new AbiEncodingBytesSizeMismatchError({
      expectedSize: Number.parseInt(paramSize, 10),
      value
    });
  return { dynamic: false, encoded: padHex(hex, { dir: "right" }) };
}
function getArrayComponents(type) {
  const matches = type.match(/^(.*)\[(\d+)?\]$/);
  return matches ? (
    // Return `null` if the array is dynamic.
    [matches[2] ? Number(matches[2]) : null, matches[1]]
  ) : void 0;
}
function isDynamicType(param) {
  const { type } = param;
  if (type === "string")
    return true;
  if (type === "bytes")
    return true;
  if (type.endsWith("[]"))
    return true;
  if (type === "tuple")
    return param.components.some(isDynamicType);
  const arrayComponents = getArrayComponents(type);
  if (arrayComponents)
    return isDynamicType({ ...param, type: arrayComponents[1] });
  return false;
}
var zeros, integerBounds;
var init_encodeAbiParameters = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/encodeAbiParameters.js"() {
    init_abi();
    init_address();
    init_base();
    init_encoding();
    init_isAddress();
    init_concat();
    init_pad();
    init_size();
    init_toHex();
    init_regex2();
    __name(encodeAbiParameters, "encodeAbiParameters");
    zeros = "0".repeat(64);
    integerBounds = /* @__PURE__ */ new Map();
    __name(compile, "compile");
    __name(encode, "encode");
    __name(encodeArrayValue, "encodeArrayValue");
    __name(encodeTupleValue, "encodeTupleValue");
    __name(encodeParts, "encodeParts");
    __name(word, "word");
    __name(encodeBytes, "encodeBytes");
    __name(getArrayComponents, "getArrayComponents");
    __name(isDynamicType, "isDynamicType");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/slice.js
function slice(value, start, end, { strict } = {}) {
  if (isHex(value, { strict: false }))
    return sliceHex(value, start, end, {
      strict
    });
  return sliceBytes(value, start, end, {
    strict
  });
}
function assertStartOffset(value, start) {
  if (typeof start === "number" && start > 0 && start > size(value) - 1)
    throw new SliceOffsetOutOfBoundsError({
      offset: start,
      position: "start",
      size: size(value)
    });
}
function assertEndOffset(value, start, end) {
  if (typeof start === "number" && typeof end === "number" && size(value) !== end - start) {
    throw new SliceOffsetOutOfBoundsError({
      offset: end,
      position: "end",
      size: size(value)
    });
  }
}
function sliceBytes(value_, start, end, { strict } = {}) {
  assertStartOffset(value_, start);
  const value = value_.slice(start, end);
  if (strict)
    assertEndOffset(value, start, end);
  return value;
}
function sliceHex(value_, start, end, { strict } = {}) {
  assertStartOffset(value_, start);
  const hex = value_.startsWith("0x") ? value_.slice(2) : value_.replace("0x", "");
  const value = `0x${hex.slice((start ?? 0) * 2, (end ?? value_.length) * 2)}`;
  if (strict)
    assertEndOffset(value, start, end);
  return value;
}
var init_slice = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/data/slice.js"() {
    init_data();
    init_isHex();
    init_size();
    __name(slice, "slice");
    __name(assertStartOffset, "assertStartOffset");
    __name(assertEndOffset, "assertEndOffset");
    __name(sliceBytes, "sliceBytes");
    __name(sliceHex, "sliceHex");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toFunctionSelector.js
var toFunctionSelector;
var init_toFunctionSelector = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/hash/toFunctionSelector.js"() {
    init_slice();
    init_toSignatureHash();
    toFunctionSelector = /* @__PURE__ */ __name((fn) => slice(toSignatureHash(fn), 0, 4), "toFunctionSelector");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/getAbiItem.js
function getAbiItem(parameters) {
  const { abi: abi2, args = [], name } = parameters;
  const isSelector = isHex(name, { strict: false });
  const abiItems = abi2.filter((abiItem) => {
    if (isSelector) {
      if (abiItem.type === "function")
        return toFunctionSelector(abiItem) === name;
      if (abiItem.type === "event")
        return toEventSelector(abiItem) === name;
      return false;
    }
    return "name" in abiItem && abiItem.name === name;
  });
  if (abiItems.length === 0)
    return void 0;
  if (abiItems.length === 1)
    return abiItems[0];
  let matchedAbiItem;
  for (const abiItem of abiItems) {
    if (!("inputs" in abiItem))
      continue;
    if (!args || args.length === 0) {
      if (!abiItem.inputs || abiItem.inputs.length === 0)
        return abiItem;
      continue;
    }
    if (!abiItem.inputs)
      continue;
    if (abiItem.inputs.length === 0)
      continue;
    if (abiItem.inputs.length !== args.length)
      continue;
    const matched = args.every((arg, index) => {
      const abiParameter = "inputs" in abiItem && abiItem.inputs[index];
      if (!abiParameter)
        return false;
      return isArgOfType(arg, abiParameter);
    });
    if (matched) {
      if (matchedAbiItem && "inputs" in matchedAbiItem && matchedAbiItem.inputs) {
        const ambiguousTypes = getAmbiguousTypes(abiItem.inputs, matchedAbiItem.inputs, args);
        if (ambiguousTypes)
          throw new AbiItemAmbiguityError({
            abiItem,
            type: ambiguousTypes[0]
          }, {
            abiItem: matchedAbiItem,
            type: ambiguousTypes[1]
          });
      }
      matchedAbiItem = abiItem;
    }
  }
  if (matchedAbiItem)
    return matchedAbiItem;
  return abiItems[0];
}
function isArgOfType(arg, abiParameter) {
  const argType = typeof arg;
  const abiParameterType = abiParameter.type;
  switch (abiParameterType) {
    case "address":
      return isAddress(arg, { strict: false });
    case "bool":
      return argType === "boolean";
    case "function":
      return argType === "string";
    case "string":
      return argType === "string";
    default: {
      if (abiParameterType === "tuple" && "components" in abiParameter)
        return Object.values(abiParameter.components).every((component, index) => {
          return argType === "object" && isArgOfType(getComponentValue(arg, component, index), component);
        });
      if (/^u?int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?$/.test(abiParameterType)) {
        if (typeof arg !== "bigint" && typeof arg !== "number")
          return false;
        if (typeof arg === "number" && !Number.isInteger(arg))
          return false;
        const signed = abiParameterType.startsWith("int");
        const bits = Number.parseInt(abiParameterType.replace(/^u?int/, "") || "256", 10);
        const max = 2n ** (BigInt(bits) - (signed ? 1n : 0n)) - 1n;
        const min = signed ? -max - 1n : 0n;
        return arg >= min && arg <= max;
      }
      if (/^bytes([1-9]|1[0-9]|2[0-9]|3[0-2])?$/.test(abiParameterType)) {
        if (typeof arg !== "string" && !(arg instanceof Uint8Array))
          return false;
        const bytes = abiParameterType.slice(5);
        if (!bytes)
          return arg instanceof Uint8Array || isHex(arg);
        if (typeof arg === "string" && !isHex(arg))
          return false;
        return size(arg) === Number.parseInt(bytes, 10);
      }
      const arrayComponents = getArrayComponents(abiParameterType);
      if (arrayComponents) {
        const [length, type] = arrayComponents;
        return Array.isArray(arg) && (length === null || arg.length === length) && arg.every((x) => isArgOfType(x, { ...abiParameter, type }));
      }
      return false;
    }
  }
}
function getAmbiguousTypes(sourceParameters, targetParameters, args) {
  for (const parameterIndex in sourceParameters) {
    const sourceParameter = sourceParameters[parameterIndex];
    const targetParameter = targetParameters[parameterIndex];
    if (!targetParameter)
      continue;
    if (sourceParameter.type === "tuple" && targetParameter.type === "tuple" && "components" in sourceParameter && "components" in targetParameter) {
      const value2 = args[parameterIndex];
      const types2 = getAmbiguousTypes(sourceParameter.components, targetParameter.components, sourceParameter.components.map((component, index) => getComponentValue(value2, component, index)));
      if (types2)
        return types2;
      continue;
    }
    const sourceArray = getArrayComponents(sourceParameter.type);
    const targetArray = getArrayComponents(targetParameter.type);
    if (sourceArray && targetArray) {
      const types2 = getAmbiguousTypes([{ ...sourceParameter, type: sourceArray[1] }], [{ ...targetParameter, type: targetArray[1] }], [args[parameterIndex]?.[0]]);
      if (types2)
        return types2;
      if (sourceArray[1] === targetArray[1] && sourceParameter.type !== targetParameter.type)
        return [sourceParameter.type, targetParameter.type];
      continue;
    }
    const types = [sourceParameter.type, targetParameter.type];
    const value = args[parameterIndex];
    const ambiguous = (() => {
      if (types.includes("address") && (types.includes("string") || types.includes("bytes")))
        return value === void 0 || isAddress(value, { strict: false });
      if (sourceParameter.type !== targetParameter.type)
        return true;
      return false;
    })();
    if (ambiguous)
      return types;
  }
  return;
}
function getComponentValue(arg, component, index) {
  if (Array.isArray(arg))
    return arg[index];
  return arg?.[component.name];
}
var init_getAbiItem = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/getAbiItem.js"() {
    init_abi();
    init_isHex();
    init_isAddress();
    init_size();
    init_toEventSelector();
    init_toFunctionSelector();
    init_encodeAbiParameters();
    __name(getAbiItem, "getAbiItem");
    __name(isArgOfType, "isArgOfType");
    __name(getAmbiguousTypes, "getAmbiguousTypes");
    __name(getComponentValue, "getComponentValue");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/prepareEncodeFunctionData.js
function prepareEncodeFunctionData(parameters) {
  const { abi: abi2, args, functionName } = parameters;
  let abiItem = abi2[0];
  if (functionName) {
    const item = getAbiItem({
      abi: abi2,
      args,
      name: functionName
    });
    if (!item)
      throw new AbiFunctionNotFoundError(functionName, { docsPath });
    abiItem = item;
  }
  if (abiItem.type !== "function")
    throw new AbiFunctionNotFoundError(void 0, { docsPath });
  const signature = formatAbiItem2(abiItem);
  let selector = selectors.get(signature);
  if (!selector) {
    selector = toFunctionSelector(signature);
    selectors.set(signature, selector);
  }
  return {
    abi: [abiItem],
    functionName: selector
  };
}
var docsPath, selectors;
var init_prepareEncodeFunctionData = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/prepareEncodeFunctionData.js"() {
    init_abi();
    init_toFunctionSelector();
    init_lru();
    init_formatAbiItem2();
    init_getAbiItem();
    docsPath = "/docs/contract/encodeFunctionData";
    selectors = /* @__PURE__ */ new LruMap(1024);
    __name(prepareEncodeFunctionData, "prepareEncodeFunctionData");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/encodeFunctionData.js
function encodeFunctionData(parameters) {
  const { args } = parameters;
  const { abi: abi2, functionName } = (() => {
    if (parameters.abi.length === 1 && parameters.functionName?.startsWith("0x"))
      return parameters;
    return prepareEncodeFunctionData(parameters);
  })();
  const abiItem = abi2[0];
  const signature = functionName;
  if (!("inputs" in abiItem && abiItem.inputs))
    return signature;
  const data = encodeAbiParameters(abiItem.inputs, args ?? []);
  return `${signature}${data.slice(2)}`;
}
var init_encodeFunctionData = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/encodeFunctionData.js"() {
    init_encodeAbiParameters();
    init_prepareEncodeFunctionData();
    __name(encodeFunctionData, "encodeFunctionData");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/cursor.js
var NegativeOffsetError, PositionOutOfBoundsError, RecursiveReadLimitExceededError;
var init_cursor = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/errors/cursor.js"() {
    init_base();
    NegativeOffsetError = class extends BaseError2 {
      static {
        __name(this, "NegativeOffsetError");
      }
      constructor({ offset }) {
        super(`Offset \`${offset}\` cannot be negative.`, {
          name: "NegativeOffsetError"
        });
      }
    };
    PositionOutOfBoundsError = class extends BaseError2 {
      static {
        __name(this, "PositionOutOfBoundsError");
      }
      constructor({ length, position }) {
        super(`Position \`${position}\` is out of bounds (\`0 < position < ${length}\`).`, { name: "PositionOutOfBoundsError" });
      }
    };
    RecursiveReadLimitExceededError = class extends BaseError2 {
      static {
        __name(this, "RecursiveReadLimitExceededError");
      }
      constructor({ count, limit }) {
        super(`Recursive read limit of \`${limit}\` exceeded (recursive read count: \`${count}\`).`, { name: "RecursiveReadLimitExceededError" });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/cursor.js
function createCursor(bytes, { recursiveReadLimit = 8192 } = {}) {
  const cursor = Object.create(staticCursor);
  cursor.bytes = bytes;
  cursor._dataView = void 0;
  cursor.positionReads = void 0;
  cursor.recursiveReadLimit = recursiveReadLimit;
  return cursor;
}
var staticCursor;
var init_cursor2 = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/cursor.js"() {
    init_cursor();
    staticCursor = {
      bytes: new Uint8Array(),
      // Created on first use: most cursors (e.g. ABI decoding) only read bytes.
      get dataView() {
        const cursor = this;
        cursor._dataView ??= new DataView(this.bytes.buffer ?? this.bytes, this.bytes.byteOffset, this.bytes.byteLength);
        return cursor._dataView;
      },
      position: 0,
      positionReads: void 0,
      recursiveReadCount: 0,
      recursiveReadLimit: Number.POSITIVE_INFINITY,
      assertReadLimit() {
        if (this.recursiveReadCount >= this.recursiveReadLimit)
          throw new RecursiveReadLimitExceededError({
            count: this.recursiveReadCount + 1,
            limit: this.recursiveReadLimit
          });
      },
      assertPosition(position) {
        if (position < 0 || position > this.bytes.length - 1)
          throw new PositionOutOfBoundsError({
            length: this.bytes.length,
            position
          });
      },
      decrementPosition(offset) {
        if (offset < 0)
          throw new NegativeOffsetError({ offset });
        const position = this.position - offset;
        this.assertPosition(position);
        this.position = position;
      },
      incrementPosition(offset) {
        if (offset < 0)
          throw new NegativeOffsetError({ offset });
        const position = this.position + offset;
        this.assertPosition(position);
        this.position = position;
      },
      inspectByte(position_) {
        const position = position_ ?? this.position;
        this.assertPosition(position);
        return this.bytes[position];
      },
      inspectBytes(length, position_) {
        const position = position_ ?? this.position;
        this.assertPosition(position + length - 1);
        return this.bytes.subarray(position, position + length);
      },
      inspectUint8(position_) {
        const position = position_ ?? this.position;
        this.assertPosition(position);
        return this.bytes[position];
      },
      inspectUint16(position_) {
        const position = position_ ?? this.position;
        this.assertPosition(position + 1);
        return this.dataView.getUint16(position);
      },
      inspectUint24(position_) {
        const position = position_ ?? this.position;
        this.assertPosition(position + 2);
        return (this.dataView.getUint16(position) << 8) + this.dataView.getUint8(position + 2);
      },
      inspectUint32(position_) {
        const position = position_ ?? this.position;
        this.assertPosition(position + 3);
        return this.dataView.getUint32(position);
      },
      pushByte(byte) {
        this.assertPosition(this.position);
        this.bytes[this.position] = byte;
        this.position++;
      },
      pushBytes(bytes) {
        this.assertPosition(this.position + bytes.length - 1);
        this.bytes.set(bytes, this.position);
        this.position += bytes.length;
      },
      pushUint8(value) {
        this.assertPosition(this.position);
        this.bytes[this.position] = value;
        this.position++;
      },
      pushUint16(value) {
        this.assertPosition(this.position + 1);
        this.dataView.setUint16(this.position, value);
        this.position += 2;
      },
      pushUint24(value) {
        this.assertPosition(this.position + 2);
        this.dataView.setUint16(this.position, value >> 8);
        this.dataView.setUint8(this.position + 2, value & ~4294967040);
        this.position += 3;
      },
      pushUint32(value) {
        this.assertPosition(this.position + 3);
        this.dataView.setUint32(this.position, value);
        this.position += 4;
      },
      readByte() {
        this.assertReadLimit();
        this._touch();
        const value = this.inspectByte();
        this.position++;
        return value;
      },
      readBytes(length, size2) {
        this.assertReadLimit();
        this._touch();
        const value = this.inspectBytes(length);
        this.position += size2 ?? length;
        return value;
      },
      readUint8() {
        this.assertReadLimit();
        this._touch();
        const value = this.inspectUint8();
        this.position += 1;
        return value;
      },
      readUint16() {
        this.assertReadLimit();
        this._touch();
        const value = this.inspectUint16();
        this.position += 2;
        return value;
      },
      readUint24() {
        this.assertReadLimit();
        this._touch();
        const value = this.inspectUint24();
        this.position += 3;
        return value;
      },
      readUint32() {
        this.assertReadLimit();
        this._touch();
        const value = this.inspectUint32();
        this.position += 4;
        return value;
      },
      get remaining() {
        return this.bytes.length - this.position;
      },
      setPosition(position) {
        const oldPosition = this.position;
        this.assertPosition(position);
        this.position = position;
        return () => this.position = oldPosition;
      },
      _touch() {
        if (this.recursiveReadLimit === Number.POSITIVE_INFINITY)
          return;
        const index = this.position >>> 3;
        let reads = this.positionReads;
        if (!reads || index >= reads.length) {
          const next = new Uint8Array(Math.max(index + 1, (reads?.length ?? 8) * 2));
          if (reads)
            next.set(reads);
          reads = this.positionReads = next;
        }
        const mask = 1 << (this.position & 7);
        if (reads[index] & mask)
          this.recursiveReadCount++;
        else
          reads[index] |= mask;
      }
    };
    __name(createCursor, "createCursor");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/fromBytes.js
function bytesToBool(bytes_, opts = {}) {
  let bytes = bytes_;
  if (typeof opts.size !== "undefined") {
    assertSize(bytes, { size: opts.size });
    bytes = trim(bytes);
  }
  if (bytes.length > 1 || bytes[0] > 1)
    throw new InvalidBytesBooleanError(bytes);
  return Boolean(bytes[0]);
}
function bytesToNumber(bytes, opts = {}) {
  if (typeof opts.size !== "undefined")
    assertSize(bytes, { size: opts.size });
  if (!opts.signed && bytes.length > 0) {
    let i = 0;
    while (i < bytes.length && bytes[i] === 0)
      i++;
    if (bytes.length - i <= 6) {
      let value = 0;
      for (; i < bytes.length; i++)
        value = value * 256 + bytes[i];
      return value;
    }
  }
  const hex = bytesToHex(bytes);
  return hexToNumber(hex, opts);
}
var init_fromBytes = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/encoding/fromBytes.js"() {
    init_encoding();
    init_trim();
    init_fromHex();
    init_toHex();
    __name(bytesToBool, "bytesToBool");
    __name(bytesToNumber, "bytesToNumber");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/decodeAbiParameters.js
function decodeAbiParameters(params, data) {
  const bytes = typeof data === "string" ? hexToBytes(data) : data;
  const cursor = createCursor(bytes);
  if (size(bytes) === 0 && params.length > 0)
    throw new AbiDecodingZeroDataError();
  if (size(data) && size(data) < 32)
    throw new AbiDecodingDataSizeTooSmallError({
      data: typeof data === "string" ? data : bytesToHex(data),
      params,
      size: size(data)
    });
  const budget = { limit: bytes.length * 32, used: 0 };
  let consumed = 0;
  const values = [];
  for (let i = 0; i < params.length; ++i) {
    const param = compile2(params[i]);
    cursor.position = consumed;
    values.push(decodeParameter(cursor, param, budget, 0));
    consumed += lastSize;
  }
  return values;
}
function compile2(param) {
  const compiled = {
    dynamic: false,
    kind: "invalid",
    param,
    child: void 0,
    length: null,
    components: void 0,
    unnamed: false,
    size: 0,
    signed: false
  };
  if (typeof param !== "object" || param === null)
    return compiled;
  const { type } = param;
  if (typeof type !== "string")
    return compiled;
  const arrayComponents = getArrayComponents(type);
  if (arrayComponents) {
    const [length, innerType] = arrayComponents;
    compiled.kind = "array";
    compiled.length = length;
    compiled.child = compile2({ ...param, type: innerType });
    compiled.dynamic = length === null || compiled.child.dynamic;
    return compiled;
  }
  if (type === "tuple") {
    compiled.kind = "tuple";
    const { components } = param;
    if (!Array.isArray(components) || !components.every((component) => typeof component === "object"))
      return compiled;
    compiled.components = components.map(compile2);
    compiled.unnamed = components.length === 0 || components.some(({ name }) => !name);
    compiled.dynamic = compiled.components.some(({ dynamic }) => dynamic);
    return compiled;
  }
  if (type === "address")
    compiled.kind = "address";
  else if (type === "bool")
    compiled.kind = "bool";
  else if (type.startsWith("bytes")) {
    const [_, size2] = type.split("bytes");
    if (size2) {
      compiled.kind = "fixedBytes";
      compiled.size = Number.parseInt(size2, 10);
    } else {
      compiled.kind = "bytes";
      compiled.dynamic = type === "bytes";
    }
  } else if (type.startsWith("uint") || type.startsWith("int")) {
    compiled.kind = "number";
    compiled.signed = type.startsWith("int");
    compiled.size = Number.parseInt(type.split("int")[1] || "256", 10);
  } else if (type === "string") {
    compiled.kind = "string";
    compiled.dynamic = true;
  }
  return compiled;
}
function decodeParameter(cursor, param, budget, staticPosition) {
  lastSize = 32;
  switch (param.kind) {
    case "address":
      return decodeAddress(cursor);
    case "array":
      return decodeArray(cursor, param, budget, staticPosition);
    case "bool":
      return decodeBool(cursor);
    case "bytes":
      return decodeBytes(cursor, budget, staticPosition);
    case "fixedBytes":
      return bytesToHex(cursor.readBytes(param.size, 32));
    case "number":
      return decodeNumber(cursor, param);
    case "string":
      return decodeString(cursor, budget, staticPosition);
    case "tuple":
      return decodeTuple(cursor, param, budget, staticPosition);
  }
  const type = param.param.type;
  getArrayComponents(type);
  throw new InvalidAbiDecodingTypeError(type, {
    docsPath: "/docs/contract/decodeAbiParameters"
  });
}
function readNumber(cursor) {
  return wordToNumber(cursor.readBytes(32));
}
function wordToNumber(word2, signed) {
  let high = 0;
  for (let i = 0; i < 25; i++)
    high |= word2[i];
  if (high === 0 && word2[25] < 32)
    return (word2[25] << 16 | word2[26] << 8 | word2[27]) * 4294967296 + ((word2[28] << 24 | word2[29] << 16 | word2[30] << 8 | word2[31]) >>> 0);
  return bytesToNumber(word2, { signed });
}
function decodeAddress(cursor) {
  const value = cursor.readBytes(32);
  return checksumAddress(bytesToHex(value.subarray(12)));
}
function decodeArray(cursor, param, budget, staticPosition) {
  const child = param.child;
  if (param.length === null) {
    const offset = readNumber(cursor);
    const start = staticPosition + offset;
    const startOfData = start + 32;
    cursor.setPosition(start);
    const length = readNumber(cursor);
    let consumed2 = 0;
    const value2 = [];
    for (let i = 0; i < length; ++i) {
      cursor.setPosition(startOfData + (child.dynamic ? i * 32 : consumed2));
      value2.push(decodeParameter(cursor, child, budget, startOfData));
      consumed2 += lastSize;
      if (lastSize === 0) {
        cursor.assertReadLimit();
        cursor._touch();
      }
    }
    cursor.setPosition(staticPosition + 32);
    lastSize = 32;
    return value2;
  }
  if (child.dynamic) {
    const offset = readNumber(cursor);
    const start = staticPosition + offset;
    const value2 = [];
    for (let i = 0; i < param.length; ++i) {
      cursor.setPosition(start + i * 32);
      value2.push(decodeParameter(cursor, child, budget, start));
    }
    cursor.setPosition(staticPosition + 32);
    lastSize = 32;
    return value2;
  }
  let consumed = 0;
  const value = [];
  for (let i = 0; i < param.length; ++i) {
    value.push(decodeParameter(cursor, child, budget, staticPosition + consumed));
    consumed += lastSize;
    if (lastSize === 0) {
      cursor.assertReadLimit();
      cursor._touch();
    }
  }
  lastSize = consumed;
  return value;
}
function decodeBool(cursor) {
  const value = cursor.readBytes(32);
  let high = 0;
  for (let i = 0; i < 31; i++)
    high |= value[i];
  if (high === 0 && value[31] <= 1)
    return value[31] === 1;
  return bytesToBool(value, { size: 32 });
}
function decodeBytes(cursor, budget, staticPosition) {
  const offset = readNumber(cursor);
  cursor.setPosition(staticPosition + offset);
  const length = readNumber(cursor);
  if (length === 0) {
    cursor.setPosition(staticPosition + 32);
    return "0x";
  }
  const data = cursor.readBytes(length);
  budget.used += length;
  if (budget.used > budget.limit)
    throw new AbiDecodingSizeLimitExceededError({ limit: budget.limit });
  cursor.setPosition(staticPosition + 32);
  return bytesToHex(data);
}
function decodeNumber(cursor, param) {
  const { signed, size: size2 } = param;
  const position = cursor.position;
  const value = cursor.readBytes(32);
  if (!(size2 > 48))
    return wordToNumber(value, signed);
  const view = cursor.dataView;
  const result = view.getBigUint64(position) << 192n | view.getBigUint64(position + 8) << 128n | view.getBigUint64(position + 16) << 64n | view.getBigUint64(position + 24);
  if (signed && value[0] >= 128)
    return result - (1n << 256n);
  return result;
}
function decodeTuple(cursor, param, budget, staticPosition) {
  const { components, unnamed } = param;
  if (!components) {
    readComponents(param.param);
    throw new InvalidAbiDecodingTypeError(param.param.type, {
      docsPath: "/docs/contract/decodeAbiParameters"
    });
  }
  const value = unnamed ? [] : {};
  let consumed = 0;
  if (param.dynamic) {
    const offset = readNumber(cursor);
    const start = staticPosition + offset;
    for (let i = 0; i < components.length; ++i) {
      const component = components[i];
      cursor.setPosition(start + consumed);
      const data = decodeParameter(cursor, component, budget, start);
      consumed += lastSize;
      value[unnamed ? i : component.param.name] = data;
    }
    cursor.setPosition(staticPosition + 32);
    lastSize = 32;
    return value;
  }
  for (let i = 0; i < components.length; ++i) {
    const component = components[i];
    const data = decodeParameter(cursor, component, budget, staticPosition);
    value[unnamed ? i : component.param.name] = data;
    consumed += lastSize;
  }
  lastSize = consumed;
  return value;
}
function readComponents(param) {
  return param.components.length === 0 || param.components.some(({ name }) => !name);
}
function decodeString(cursor, budget, staticPosition) {
  const offset = readNumber(cursor);
  const start = staticPosition + offset;
  cursor.setPosition(start);
  const length = readNumber(cursor);
  if (length === 0) {
    cursor.setPosition(staticPosition + 32);
    return "";
  }
  const data = cursor.readBytes(length, 32);
  budget.used += length;
  if (budget.used > budget.limit)
    throw new AbiDecodingSizeLimitExceededError({ limit: budget.limit });
  const value = (decoder ??= new TextDecoder("utf-8", {
    ignoreBOM: true
  })).decode(data);
  cursor.setPosition(staticPosition + 32);
  return value;
}
var lastSize, decoder, AbiDecodingSizeLimitExceededError;
var init_decodeAbiParameters = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/decodeAbiParameters.js"() {
    init_abi();
    init_base();
    init_getAddress();
    init_cursor2();
    init_size();
    init_fromBytes();
    init_toBytes();
    init_toHex();
    init_encodeAbiParameters();
    __name(decodeAbiParameters, "decodeAbiParameters");
    __name(compile2, "compile");
    lastSize = 0;
    __name(decodeParameter, "decodeParameter");
    __name(readNumber, "readNumber");
    __name(wordToNumber, "wordToNumber");
    __name(decodeAddress, "decodeAddress");
    __name(decodeArray, "decodeArray");
    __name(decodeBool, "decodeBool");
    __name(decodeBytes, "decodeBytes");
    __name(decodeNumber, "decodeNumber");
    __name(decodeTuple, "decodeTuple");
    __name(readComponents, "readComponents");
    __name(decodeString, "decodeString");
    AbiDecodingSizeLimitExceededError = class extends BaseError2 {
      static {
        __name(this, "AbiDecodingSizeLimitExceededError");
      }
      constructor({ limit }) {
        super(`Decoded \`bytes\` and \`string\` values exceed the size limit of ${limit} bytes.`, { name: "AbiDecodingSizeLimitExceededError" });
      }
    };
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/decodeFunctionResult.js
function decodeFunctionResult(parameters) {
  const { abi: abi2, args, functionName, data } = parameters;
  let abiItem = abi2[0];
  if (functionName) {
    const item = getAbiItem({ abi: abi2, args, name: functionName });
    if (!item)
      throw new AbiFunctionNotFoundError(functionName, { docsPath: docsPath2 });
    abiItem = item;
  }
  if (abiItem.type !== "function")
    throw new AbiFunctionNotFoundError(void 0, { docsPath: docsPath2 });
  if (!abiItem.outputs)
    throw new AbiFunctionOutputsNotFoundError(abiItem.name, { docsPath: docsPath2 });
  const values = decodeAbiParameters(abiItem.outputs, data);
  if (values && values.length > 1)
    return values;
  if (values && values.length === 1)
    return values[0];
  return void 0;
}
var docsPath2;
var init_decodeFunctionResult = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/decodeFunctionResult.js"() {
    init_abi();
    init_decodeAbiParameters();
    init_getAbiItem();
    docsPath2 = "/docs/contract/decodeFunctionResult";
    __name(decodeFunctionResult, "decodeFunctionResult");
  }
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/decodeFunctionData.js
function decodeFunctionData(parameters) {
  const { abi: abi2, data } = parameters;
  const signature = slice(data, 0, 4);
  const description = abi2.find((x) => x.type === "function" && signature === toFunctionSelector(formatAbiItem2(x)));
  if (!description)
    throw new AbiFunctionSignatureNotFoundError(signature, {
      docsPath: "/docs/contract/decodeFunctionData"
    });
  return {
    functionName: description.name,
    args: "inputs" in description && description.inputs && description.inputs.length > 0 ? decodeAbiParameters(description.inputs, slice(data, 4)) : void 0
  };
}
var init_decodeFunctionData = __esm({
  "../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/utils/abi/decodeFunctionData.js"() {
    init_abi();
    init_slice();
    init_toFunctionSelector();
    init_decodeAbiParameters();
    init_formatAbiItem2();
    __name(decodeFunctionData, "decodeFunctionData");
  }
});

// pilot-scope.mjs


// ../deploy/verified-deployment.json
var verified_deployment_default = {
  manifest: {
    chain: 56,
    factory: "0xed15f23157d487ad6e557aa684637791601eddcf",
    deployer: "0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
    factoryCodeHash: "0x29fea49e2c6de75b81028250a4c3202fafd0d7312bd4192e837c71145e75e37c",
    deploymentDataHash: "0x530d309db72855486bee248813629898a94eec38c7672afa218727ffc5f602de",
    deployTx: "0x09192c0e067ad4deec5d6eba1f574116b0d02941708327b5c05620ce30156158",
    routes: [
      {
        chain: 56,
        asset: "SO",
        registry: "0x5f39e24f5be26f9f953c5e0828fe040d3663428f",
        token: "0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f",
        tokenCodeHash: "0xf12ce2ecc4ab4b3ac120d46feca6529c95c7a6671391e5b3e2e9acafe37cadbf",
        maxOrderRaw: "1000000000000000000000",
        routeRevision: "1",
        reviewer: "0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
        attester: "0xbe70ecc9d02177d6de945c299751cfb2296a5893",
        operator: "0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad",
        treasury: "0x6029bf3c9beef827d7195bb9c11ce8c93eeb35eb",
        quoteSigner: "0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32",
        registryCodeHash: "0x8218cb90ac5263df615b43b714bf0cc612dc810d593c6538372160948ccafef4"
      },
      {
        chain: 56,
        asset: "USDT",
        registry: "0xdf640f0053fa91c620c081fa23acb26fdea05f0b",
        token: "0x55d398326f99059ff775485246999027b3197955",
        tokenCodeHash: "0x97a48aa4c129657440dafdacd4c836389734d28cc4a0ca7403e68da660a74a59",
        maxOrderRaw: "1000000000000000000000",
        routeRevision: "1",
        reviewer: "0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
        attester: "0xbe70ecc9d02177d6de945c299751cfb2296a5893",
        operator: "0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad",
        treasury: "0x6029bf3c9beef827d7195bb9c11ce8c93eeb35eb",
        quoteSigner: "0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32",
        registryCodeHash: "0xb70c6e15b2f2d9d957f1b3b9bf8c62ab49e4f371ad703cd25bae9fa99a255d3a"
      },
      {
        chain: 56,
        asset: "USDC",
        registry: "0x444db18095eedb4b2b88d9d068f82c68b09c80fb",
        token: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
        tokenCodeHash: "0x56069ff2fd59ae482f7984aa894b6d3bc84cb910354dcda9cd6c828d61526914",
        maxOrderRaw: "1000000000000000000000",
        routeRevision: "1",
        reviewer: "0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
        attester: "0xbe70ecc9d02177d6de945c299751cfb2296a5893",
        operator: "0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad",
        treasury: "0x6029bf3c9beef827d7195bb9c11ce8c93eeb35eb",
        quoteSigner: "0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32",
        registryCodeHash: "0x9ef5cb11760827545b2974b0bb1273dff62efba2ebb058ad803c2ec96be9cf7a"
      }
    ]
  },
  proof: [
    {
      chain: 56,
      asset: "SO",
      token: "0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f",
      registry: "0x5f39e24f5be26f9f953c5e0828fe040d3663428f",
      factory: "0xed15f23157d487ad6e557aa684637791601eddcf",
      deployTx: "0x09192c0e067ad4deec5d6eba1f574116b0d02941708327b5c05620ce30156158",
      tokenCodeHash: "0xf12ce2ecc4ab4b3ac120d46feca6529c95c7a6671391e5b3e2e9acafe37cadbf",
      registryCodeHash: "0x8218cb90ac5263df615b43b714bf0cc612dc810d593c6538372160948ccafef4",
      closedAtDeploy: true,
      dualFinalized: true,
      providerA: "bsc-rpc.publicnode.com",
      providerB: "bnb-mainnet.g.alchemy.com",
      blockNumber: "141710138",
      blockHash: "0x4357602724c4631abd7b014fbb30843c1b6eb888c09d99f88ba43f9a60b4294d",
      blockTime: "1798337490",
      independentCheckDigest: "0xa73f9a1f2bbbab706d76a45583ea035e0f4b3ee80b57c95904d97ea9ff3c2372"
    },
    {
      chain: 56,
      asset: "USDT",
      token: "0x55d398326f99059ff775485246999027b3197955",
      registry: "0xdf640f0053fa91c620c081fa23acb26fdea05f0b",
      factory: "0xed15f23157d487ad6e557aa684637791601eddcf",
      deployTx: "0x09192c0e067ad4deec5d6eba1f574116b0d02941708327b5c05620ce30156158",
      tokenCodeHash: "0x97a48aa4c129657440dafdacd4c836389734d28cc4a0ca7403e68da660a74a59",
      registryCodeHash: "0xb70c6e15b2f2d9d957f1b3b9bf8c62ab49e4f371ad703cd25bae9fa99a255d3a",
      closedAtDeploy: true,
      dualFinalized: true,
      providerA: "bsc-rpc.publicnode.com",
      providerB: "bnb-mainnet.g.alchemy.com",
      blockNumber: "141710138",
      blockHash: "0x4357602724c4631abd7b014fbb30843c1b6eb888c09d99f88ba43f9a60b4294d",
      blockTime: "1798337490",
      independentCheckDigest: "0x42ae9e7e5e654fd205d62e2944ab3fdf2e05632c3c634f179603550668542a18"
    },
    {
      chain: 56,
      asset: "USDC",
      token: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
      registry: "0x444db18095eedb4b2b88d9d068f82c68b09c80fb",
      factory: "0xed15f23157d487ad6e557aa684637791601eddcf",
      deployTx: "0x09192c0e067ad4deec5d6eba1f574116b0d02941708327b5c05620ce30156158",
      tokenCodeHash: "0x56069ff2fd59ae482f7984aa894b6d3bc84cb910354dcda9cd6c828d61526914",
      registryCodeHash: "0x9ef5cb11760827545b2974b0bb1273dff62efba2ebb058ad803c2ec96be9cf7a",
      closedAtDeploy: true,
      dualFinalized: true,
      providerA: "bsc-rpc.publicnode.com",
      providerB: "bnb-mainnet.g.alchemy.com",
      blockNumber: "141710138",
      blockHash: "0x4357602724c4631abd7b014fbb30843c1b6eb888c09d99f88ba43f9a60b4294d",
      blockTime: "1798337490",
      independentCheckDigest: "0x93af78a66755ded21df6f571261397fb398ccda383d8a66775f15070867ce2ce"
    }
  ],
  observed: [
    {
      chain: 56,
      asset: "SO",
      registry: "0x5f39e24f5be26f9f953c5e0828fe040d3663428f",
      token: "0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f",
      registryCodeHash: "0x8218cb90ac5263df615b43b714bf0cc612dc810d593c6538372160948ccafef4",
      tokenCodeHash: "0xf12ce2ecc4ab4b3ac120d46feca6529c95c7a6671391e5b3e2e9acafe37cadbf",
      operator: "0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad",
      reviewer: "0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
      attester: "0xbe70ecc9d02177d6de945c299751cfb2296a5893",
      quoteSigner: "0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32",
      treasury: "0x6029bf3c9beef827d7195bb9c11ce8c93eeb35eb",
      providerA: "bsc-rpc.publicnode.com",
      providerB: "bnb-mainnet.g.alchemy.com",
      dualFinalized: true,
      blockNumber: "141710736",
      blockTime: "1798337759",
      blockHash: "0x494be899cc59b09ec4023c5967aaea5594b37d2b6db2355d7b0c67968ee08089",
      intakeActive: false,
      settlementActive: false,
      proofDigest: "0xc85293627e834437a99bf9bc93f70655603c695a8d5916026a5130cd6db5dbc2"
    },
    {
      chain: 56,
      asset: "USDT",
      registry: "0xdf640f0053fa91c620c081fa23acb26fdea05f0b",
      token: "0x55d398326f99059ff775485246999027b3197955",
      registryCodeHash: "0xb70c6e15b2f2d9d957f1b3b9bf8c62ab49e4f371ad703cd25bae9fa99a255d3a",
      tokenCodeHash: "0x97a48aa4c129657440dafdacd4c836389734d28cc4a0ca7403e68da660a74a59",
      operator: "0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad",
      reviewer: "0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
      attester: "0xbe70ecc9d02177d6de945c299751cfb2296a5893",
      quoteSigner: "0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32",
      treasury: "0x6029bf3c9beef827d7195bb9c11ce8c93eeb35eb",
      providerA: "bsc-rpc.publicnode.com",
      providerB: "bnb-mainnet.g.alchemy.com",
      dualFinalized: true,
      blockNumber: "141710736",
      blockTime: "1798337759",
      blockHash: "0x494be899cc59b09ec4023c5967aaea5594b37d2b6db2355d7b0c67968ee08089",
      intakeActive: false,
      settlementActive: false,
      proofDigest: "0x411d615d17f1ed6ad470f4818a185f656460712d60ac9939f74c587046ca15d1"
    },
    {
      chain: 56,
      asset: "USDC",
      registry: "0x444db18095eedb4b2b88d9d068f82c68b09c80fb",
      token: "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d",
      registryCodeHash: "0x9ef5cb11760827545b2974b0bb1273dff62efba2ebb058ad803c2ec96be9cf7a",
      tokenCodeHash: "0x56069ff2fd59ae482f7984aa894b6d3bc84cb910354dcda9cd6c828d61526914",
      operator: "0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad",
      reviewer: "0x6d9b70a001ea401a804d815cdd0aa2eb90775152",
      attester: "0xbe70ecc9d02177d6de945c299751cfb2296a5893",
      quoteSigner: "0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32",
      treasury: "0x6029bf3c9beef827d7195bb9c11ce8c93eeb35eb",
      providerA: "bsc-rpc.publicnode.com",
      providerB: "bnb-mainnet.g.alchemy.com",
      dualFinalized: true,
      blockNumber: "141710736",
      blockTime: "1798337759",
      blockHash: "0x494be899cc59b09ec4023c5967aaea5594b37d2b6db2355d7b0c67968ee08089",
      intakeActive: false,
      settlementActive: false,
      proofDigest: "0x8c252e8c8ddf020c7605fe13259d55f6e6058574cf8218ba18f509a9beef6b84"
    }
  ],
  receipt: {
    txHash: "0x09192c0e067ad4deec5d6eba1f574116b0d02941708327b5c05620ce30156158",
    blockNumber: "141710138",
    blockHash: "0x4357602724c4631abd7b014fbb30843c1b6eb888c09d99f88ba43f9a60b4294d",
    gasUsed: "9509981",
    effectiveGasPrice: "50000000",
    feeWei: "475499050000000",
    factory: "0xed15f23157d487ad6e557aa684637791601eddcf",
    nonce: "25",
    direct: true,
    value: "0",
    dataHash: "0x530d309db72855486bee248813629898a94eec38c7672afa218727ffc5f602de"
  },
  verifiedAt: "2026-12-27T02:16:01.516Z",
  method: "numeric block batch; independent canonical block hash checked before and after all state reads"
};

// db-links-public.json
var db_links_public_default = {
  project: "iboscmmfdiqrmahbeeqg",
  scope: "new_dedicated_db_links_closed_mall",
  namespace: "3DB480094717C9E4CC53619F6F767049",
  roles: [
    {
      role: "member",
      login: "siduo_mall_member_login_v3",
      gateway: "siduo_mall_member_gateway_v3",
      name: "SIDUO_MALL_V3_MEMBER_DB_URL_3DB480094717C9E4CC53619F6F767049",
      digest: "dcbefc5002371ecb5353d9b29fba4d27a77c6643a023562967ba4cf987f33a2c"
    },
    {
      role: "quote",
      login: "siduo_mall_quote_login_v3",
      gateway: "siduo_mall_quote_gateway_v3",
      name: "SIDUO_MALL_V3_QUOTE_DB_URL_3DB480094717C9E4CC53619F6F767049",
      digest: "15426b70be19856fd6bed28794fda9d98e16c862bc0811bb6590161277be3d53"
    },
    {
      role: "observer",
      login: "siduo_mall_observer_login_v3",
      gateway: "siduo_mall_chain_observer_v3",
      name: "SIDUO_MALL_V3_OBSERVER_DB_URL_3DB480094717C9E4CC53619F6F767049",
      digest: "d2512f777adc1aa70625d5c54349e2caaf22a2dcc948fcd3d9904e6bb5ea17ca"
    },
    {
      role: "reviewer",
      login: "siduo_mall_reviewer_login_v3",
      gateway: "siduo_mall_reviewer_gateway_v3",
      name: "SIDUO_MALL_V3_REVIEWER_DB_URL_3DB480094717C9E4CC53619F6F767049",
      digest: "4aeba3508b40c9c3a610637420d44a2b47bf6e060f391e87ee98af7a6bb458a8"
    },
    {
      role: "operator",
      login: "siduo_mall_operator_login_v3",
      gateway: "siduo_mall_operator_gateway_v3",
      name: "SIDUO_MALL_V3_OPERATOR_DB_URL_3DB480094717C9E4CC53619F6F767049",
      digest: "1b227983d0ee8dbdb9abbd79daac3651225613c05f61243b508d43db5b743c61"
    }
  ],
  status: "five_links_live_probe_passed_closed",
  probe: {
    member: true,
    quote: true,
    observer: true,
    reviewer: true,
    operator: true,
    disabledVersion: 2,
    temporaryTokenRevoked: true
  }
};

// cloud-link/deployment-public.json
var deployment_public_default = {
  status: "three_closed_transports_and_observation_scheduled",
  scope: "three existing mall closed workers, six new communication bindings, bounded minute observation",
  namespace: "41D56A9744FA8801F300DA11F03DC3E2",
  names: {
    MEMBER_QUOTE: "SIDUO_MALL_V3_MEMBER_QUOTE_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2",
    QUOTE: "SIDUO_MALL_V3_QUOTE_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2",
    ATTESTER: "SIDUO_MALL_V3_ATTESTER_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2",
    OPERATOR: "SIDUO_MALL_V3_OPERATOR_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2",
    OBSERVER: "SIDUO_MALL_V3_OBSERVER_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2",
    COORDINATOR: "SIDUO_MALL_V3_COORDINATOR_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2"
  },
  roles: [
    {
      name: "siduo-mall-quote-v3-closed",
      role: "quote",
      address: "0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32",
      status: "transport_verified_closed",
      route: true,
      preview: false
    },
    {
      name: "siduo-mall-attester-v3-closed",
      role: "attester",
      address: "0xbe70ecc9d02177d6de945c299751cfb2296a5893",
      status: "transport_verified_closed",
      route: true,
      preview: false
    },
    {
      name: "siduo-mall-operator-v3-closed",
      role: "operator",
      address: "0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad",
      status: "transport_verified_closed",
      route: true,
      preview: false
    }
  ],
  observerUntil: 1798349847458,
  observer: [
    {
      asset: "SO",
      result: "recorded",
      block: "141732289",
      hash: "0x3bc2b01325d93a78e27753297f3e651db7ae1ebc0e6b602d29e583a6bd8e2f52"
    },
    {
      asset: "USDT",
      result: "recorded",
      block: "141732289",
      hash: "0x3bc2b01325d93a78e27753297f3e651db7ae1ebc0e6b602d29e583a6bd8e2f52"
    },
    {
      asset: "USDC",
      result: "recorded",
      block: "141732289",
      hash: "0x3bc2b01325d93a78e27753297f3e651db7ae1ebc0e6b602d29e583a6bd8e2f52"
    }
  ],
  coordinator: [
    {
      role: "member",
      ok: true
    },
    {
      role: "quote",
      ok: true
    },
    {
      role: "observer",
      ok: true
    },
    {
      role: "reviewer",
      ok: true
    },
    {
      role: "operator",
      ok: true
    }
  ],
  cron: "* * * * *"
};

// worker-bindings.mjs
var routes = Object.freeze(Object.fromEntries(verified_deployment_default.manifest.routes.map((r) => [r.asset, Object.freeze({ ...r, verified: true, enabled: false })])));
var identities = Object.freeze(Object.fromEntries(deployment_public_default.roles.map((r) => [r.role, r.address])));
var bindingNames = Object.freeze({
  db: Object.fromEntries(db_links_public_default.roles.map((r) => [r.role, r.name])),
  transport: deployment_public_default.names,
  quoteEndpoint: "https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-mall-v3-quote/quote",
  signerEndpoint: "https://siduo-mall-quote-v3-closed.siduoprotocol.workers.dev/sign"
});

// ../../../../../so-reward-production-guard-candidate/node_modules/viem/_esm/index.js
init_exports();
init_decodeFunctionData();
init_decodeFunctionResult();
init_encodeAbiParameters();
init_encodeFunctionData();
init_keccak256();

// ../../payment-proof.mjs
var tokenAbi = parseAbi(["function transfer(address to,uint256 amount) returns(bool)", "event Transfer(address indexed from,address indexed to,uint256 value)"]);
var vaultAbi = parseAbi(["function pay()", "event Paid(bytes32 indexed orderKey,address indexed buyer,uint256 gross)"]);
var zero = "0x" + "0".repeat(40);

// ../../lifecycle-proof.mjs
var addr = /^0x[0-9a-f]{40}$/;
var hash2 = /^0x[0-9a-f]{64}$/;
var decimal = /^(?:0|[1-9][0-9]{0,77})$/;
var zero2 = "0x" + "0".repeat(40);
var zHash = "0x" + "0".repeat(64);
var must = /* @__PURE__ */ __name((v, m) => {
  if (!v) throw Error(m);
}, "must");
var isAddress2 = /* @__PURE__ */ __name((s) => addr.test(s ?? "") && s !== zero2, "isAddress");
var isHash = /* @__PURE__ */ __name((s) => hash2.test(s ?? "") && s !== zHash, "isHash");
var val = /* @__PURE__ */ __name((s) => {
  must(typeof s === "string" && decimal.test(s), "canonical decimal");
  return BigInt(s);
}, "val");
var vAbi = parseAbi([
  "function acceptDelivery(bytes32 d)",
  "function cancelUnpaid()",
  "function requestRefund()",
  "function token() view returns(address)",
  "function registry() view returns(address)",
  "function treasury() view returns(address)",
  "function fee() view returns(uint256)",
  "function terms() view returns(bytes32,address,address,uint128,uint16,uint64,uint64,bytes32)",
  "function status() view returns(uint8)",
  "function paymentProof() view returns(bytes32)",
  "function buyerDelivery() view returns(bytes32)",
  "function reviewProof() view returns(bytes32)",
  "function refundRequested() view returns(bool)",
  "function refundProof() view returns(bytes32)",
  "function refundArmed() view returns(bool)",
  "event PaymentAttested(bytes32 indexed orderKey,bytes32 proof)",
  "event DeliveryAccepted(bytes32 indexed orderKey,bytes32 delivery)",
  "event DeliveryReviewed(bytes32 indexed orderKey,bytes32 review)",
  "event Cancelled(bytes32 indexed orderKey)",
  "event RefundRequested(bytes32 indexed orderKey)",
  "event Refunded(bytes32 indexed orderKey,uint256 amount)",
  "event Settled(bytes32 indexed orderKey,uint256 sellerNet,uint256 fee)",
  "event ExcessRecovered(bytes32 indexed orderKey,bytes32 indexed receipt,address indexed originalSender,uint256 amount)"
]);
var rAbi = parseAbi([
  "function invoices(bytes32) view returns(address)",
  "function token() view returns(address)",
  "function treasury() view returns(address)",
  "function reviewer() view returns(address)",
  "function attester() view returns(address)",
  "function operator() view returns(address)",
  "function quoteSigner() view returns(address)",
  "function proofOrder(bytes32) view returns(bytes32)",
  "function commitment((bytes32 orderKey,address buyer,address seller,uint128 gross,uint16 feeBps,uint64 payUntil,uint64 deliverUntil,bytes32 snapshotHash)) view returns(bytes32)",
  "function register((bytes32 orderKey,address buyer,address seller,uint128 gross,uint16 feeBps,uint64 payUntil,uint64 deliverUntil,bytes32 snapshotHash))",
  "function registerWithPermit((bytes32 orderKey,address buyer,address seller,uint128 gross,uint16 feeBps,uint64 payUntil,uint64 deliverUntil,bytes32 snapshotHash),bytes signature)",
  "event Registered(bytes32 indexed key,address indexed vault,bytes32 commitment)",
  "function attestPayment(bytes32 k,bytes32 p)",
  "function review(bytes32 k,bytes32 p,bytes32 d,bytes32 r)",
  "function settle(bytes32 k,bytes32 r)",
  "function cancelUnpaid(bytes32 k)",
  "function attestRefund(bytes32 k,bytes32 r)",
  "function armRefund(bytes32 k,bytes32 r)",
  "function refund(bytes32 k,bytes32 r)",
  "function returnExcess(bytes32 receipt)"
]);
var tAbi = parseAbi(["event Transfer(address indexed from,address indexed to,uint256 value)", "function decimals() view returns(uint8)"]);
function terms(m) {
  must(m?.chain === 56 && ["SO", "USDT", "USDC"].includes(m.asset), "chain/asset");
  const entities = ["token", "registry", "vault", "buyer", "seller", "treasury", "attester", "reviewer", "operator", "quoteSigner"];
  must(entities.every((k) => isAddress2(m[k])) && new Set(entities.map((k) => m[k])).size === entities.length, "immutable distinct roles");
  must(["orderKey", "snapshotHash", "registryCodeHash", "vaultCodeHash", "tokenCodeHash"].every((k) => isHash(m[k])), "release pins");
  const gross = val(m.grossRaw), fee = val(m.feeRaw), bps = val(m.feeBps), payUntil = val(m.payUntil), deliverUntil = val(m.deliverUntil);
  must(gross > 0n && gross < 2n ** 128n && bps < 10000n && fee === gross * bps / 10000n && fee < gross && payUntil > 0n && deliverUntil > payUntil && deliverUntil < 2n ** 64n, "exact immutable amounts/time");
  return { gross, fee, bps, payUntil, deliverUntil };
}
__name(terms, "terms");
var orderedIds = ["uint256", "string", ...Array(10).fill("address"), ...Array(5).fill("bytes32"), "uint256", "uint256", "uint16", "uint64", "uint64"];
function manifestDigest(m) {
  const t = terms(m);
  return keccak256(encodeAbiParameters(orderedIds.map((type) => ({ type })), [56n, m.asset, m.token, m.registry, m.vault, m.buyer, m.seller, m.treasury, m.attester, m.reviewer, m.operator, m.quoteSigner, m.orderKey, m.snapshotHash, m.registryCodeHash, m.vaultCodeHash, m.tokenCodeHash, t.gross, t.fee, Number(t.bps), t.payUntil, t.deliverUntil]));
}
__name(manifestDigest, "manifestDigest");

// member-wallet-adapter.mjs
var E = parseAbi(["function balanceOf(address) view returns(uint256)", "function allowance(address,address) view returns(uint256)", "function approve(address,uint256)"]);
var V = parseAbi(["function status() view returns(uint8)", "function refundRequested() view returns(bool)","function buyerDelivery() view returns(bytes32)","function pay()", "function cancelUnpaid()", "function acceptDelivery(bytes32)", "function requestRefund()"]);
var R = parseAbi(["function intakeActive() view returns(bool)", "function invoices(bytes32) view returns(address)"]);
var H = /^0x[0-9a-f]{64}$/;
var U = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
var lower = /* @__PURE__ */ __name((x) => String(x).toLowerCase(), "lower");
var must2 = /* @__PURE__ */ __name((v, m) => {
  if (!v) throw Error(m);
}, "must");
function createWalletCheckout({ provider, memberApi, routePins, storage, actor, clock = /* @__PURE__ */ __name(() => Math.floor(Date.now() / 1e3), "clock") }) {
  const call = /* @__PURE__ */ __name((to, abi2, fn, args = []) => provider.request({ method: "eth_call", params: [{ to, data: encodeFunctionData({ abi: abi2, functionName: fn, args }) }, "latest"] }).then((data) => decodeFunctionResult({ abi: abi2, functionName: fn, data })), "call");
  const key = /* @__PURE__ */ __name((id, action) => "SIDUO:mall:v3:" + actor + ":" + id + ":" + action, "key");
  const get = /* @__PURE__ */ __name((id, a) => storage.getItem(key(id, a)), "get");
  const set = /* @__PURE__ */ __name((id, a, v) => {
    storage.setItem(key(id, a), v);
    must2(get(id, a) === v, "\u65E0\u6CD5\u5B89\u5168\u4FDD\u5B58\u4EA4\u6613\u72B6\u6001");
  }, "set");
  const readiness = /* @__PURE__ */ __name(async (id) => {
    must2(U.test(id), "\u8BA2\u5355\u7F16\u53F7\u65E0\u6548");
    const res = await memberApi({ op: "manifest", order: id }), v = res?.view, m = v?.manifest, r = routePins[m?.asset];
    must2(m?.orderId === id && m.buyer === actor && r?.verified === true && manifestDigest(m) === m.digest && ["asset", "registry", "token", "registryCodeHash", "tokenCodeHash", "operator", "reviewer", "attester", "quoteSigner", "treasury"].every((k) => m[k] === r[k]), "\u8BA2\u5355\u5408\u7EA6\u5C1A\u672A\u6838\u9A8C");
    const [chain, accounts] = await Promise.all([provider.request({ method: "eth_chainId" }), provider.request({ method: "eth_accounts" })]);
    must2(chain === "0x38" && lower(accounts?.[0]) === actor, "\u8BF7\u5207\u6362\u5230\u7ED1\u5B9A\u7684 BNB Chain \u94B1\u5305");
    for (const [k, pin] of [["token", m.tokenCodeHash], ["registry", m.registryCodeHash], ["vault", m.vaultCodeHash]]) must2(keccak256(await provider.request({ method: "eth_getCode", params: [m[k], "latest"] })) === pin, "\u94B1\u5305\u8282\u70B9\u5408\u7EA6\u4E0D\u5339\u914D");
    const [vault, status, intake, bal, allow,refundRequested,buyerDelivery] = await Promise.all([call(m.registry, R, "invoices", [m.orderKey]), call(m.vault, V, "status"), call(m.registry, R, "intakeActive"), call(m.token, E, "balanceOf", [actor]), call(m.token, E, "allowance", [actor, m.vault]),call(m.vault,V,"refundRequested"),call(m.vault,V,"buyerDelivery")]);
    must2(lower(vault) === m.vault, "\u8BA2\u5355\u5408\u7EA6\u5F52\u5C5E\u5F02\u5E38");
    return { m, v, status: Number(status), intake: !!intake, balance: bal, allowance: allow,refundRequested:refundRequested===true,buyerAccepted:buyerDelivery!==("0x"+"0".repeat(64)) };
  }, "readiness");
  const assertPayment = /* @__PURE__ */ __name(({ m, v, status, intake, balance, allowance }) => {
    must2(v.paymentAllowed === true && v.verifiedState?.verified === true && v.verifiedState.status === "Unpaid" && v.verifiedState.intakeActive === true && v.verifiedState.observedAt <= clock() && clock() - v.verifiedState.observedAt <= 120 && status === 0 && intake && BigInt(m.payUntil) > BigInt(clock()), "\u5F53\u524D\u8BA2\u5355\u6682\u4E0D\u53EF\u4ED8\u6B3E");
    must2(balance >= BigInt(m.grossRaw), "\u94B1\u5305\u4F59\u989D\u4E0D\u8DB3");
    return BigInt(m.grossRaw);
  }, "assertPayment");
  async function send(id, action, tx, kind) {
    must2(!get(id, action), "\u539F\u4EA4\u6613\u5B58\u5728\uFF0C\u8BF7\u5148\u6838\u9A8C\uFF0C\u4E0D\u91CD\u590D\u64CD\u4F5C");
    set(id, action, "pending_without_hash");
    let hash3;
    try {
      hash3 = await provider.request({ method: "eth_sendTransaction", params: [{ from: actor, ...tx, value: "0x0" }] });
    } catch (e) {
      if (e?.code === 4001) storage.removeItem(key(id, action));
      throw e;
    }
    must2(H.test(hash3 ?? ""), "\u4EA4\u6613\u72B6\u6001\u672A\u77E5\uFF0C\u8BF7\u6838\u9A8C\u539F\u8BA2\u5355");
    set(id, action, hash3);
    if (kind) try {
      await memberApi({ op: "receipt", order: id, kind, tx_hash: hash3 });
    } catch {
    }
    return { hash: hash3, status: "submitted" };
  }
  __name(send, "send");
  return {
    async state(id) {
      const x = await readiness(id);
      return { status: x.status, token: x.m.token, vault: x.m.vault, balanceRaw: String(x.balance), allowanceRaw: String(x.allowance), paymentAllowed: x.v.paymentAllowed === true,refundRequested:x.refundRequested,buyerAccepted:x.buyerAccepted, records: { approve: get(id, "approve"), pay: get(id, "pay"),refund:get(id,"refund"),accept:get(id,"accept") } };
    },
    // Call only from a real explicit button click in the member's wallet browser.
    async act(id, action) {
      const x = await readiness(id), m = x.m;
      if (action === "approve" || action === "pay") {
        const due = assertPayment(x);
        must2(!get(id, "pay"), "\u539F\u4ED8\u6B3E\u5F85\u6838\u9A8C");
        if (action === "approve") {
          must2(x.allowance === 0n, "\u4EC5\u63A5\u53D7\u672C\u5355\u7CBE\u786E\u6388\u6743");
          return send(id, action, { to: m.token, data: encodeFunctionData({ abi: E, functionName: "approve", args: [m.vault, due] }) });
        }
        must2(x.allowance === due, "\u8BF7\u5148\u786E\u8BA4\u672C\u5355\u7CBE\u786E\u6388\u6743");
        return send(id, action, { to: m.vault, data: encodeFunctionData({ abi: V, functionName: "pay" }) }, "order_payment");
      }
      if (action === "cancel") {
        must2(x.status === 0 && !get(id, "pay"), "\u5DF2\u4ED8\u6B3E\u6216\u5F85\u6838\u9A8C\uFF0C\u4E0D\u80FD\u53D6\u6D88");
        return send(id, action, { to: m.vault, data: encodeFunctionData({ abi: V, functionName: "cancelUnpaid" }) }, "cancelled");
      }
      if (action === "accept") {
        must2(x.status === 1&&!x.refundRequested&&!x.buyerAccepted&&!get(id,"refund") && H.test(x.v.deliveryDigest ?? ""), "\u5546\u5BB6\u5C1A\u672A\u767B\u8BB0\u5B9E\u9645\u4EA4\u4ED8");
        return send(id, action, { to: m.vault, data: encodeFunctionData({ abi: V, functionName: "acceptDelivery", args: [x.v.deliveryDigest] }) }, "delivery_accepted");
      }
      if (action === "refund") {
        must2(x.status===1&&!x.refundRequested&&!x.buyerAccepted&&!get(id,"accept"),"订单当前不可申请退款");
        return send(id, action, { to: m.vault, data: encodeFunctionData({ abi: V, functionName: "requestRefund" }) }, "refund_requested");
      }
      throw Error("\u65E0\u6548\u64CD\u4F5C");
    },
    async recover(id, action, hash3) {
      const k = { pay: "order_payment", cancel: "cancelled", accept: "delivery_accepted", refund: "refund_requested" }[action];
      must2(k && H.test(hash3 ?? ""), "\u539F\u4EA4\u6613\u54C8\u5E0C\u65E0\u6548");
      await readiness(id);
      const old = get(id, action);
      must2(!old || old === "pending_without_hash" || old === hash3, "\u539F\u54C8\u5E0C\u4E0D\u540C");
      set(id, action, hash3);
      return memberApi({ op: "receipt", order: id, kind: k, tx_hash: hash3 });
    }
  };
}
__name(createWalletCheckout, "createWalletCheckout");

// reviewer-wallet-adapter.mjs
var abi = parseAbi(["function review(bytes32 k,bytes32 p,bytes32 d,bytes32 r)", "function cancelUnpaid(bytes32 k)", "function armRefund(bytes32 k,bytes32 r)"]);
var method = { delivery_review: "review", cancel_unpaid: "cancelUnpaid", refund_review: "armRefund" };
var H2 = /^0x[0-9a-f]{64}$/;
var U2 = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
var must3 = /* @__PURE__ */ __name((v, e) => {
  if (!v) throw Error(e);
}, "must");
var lower2 = /* @__PURE__ */ __name((x) => String(x).toLowerCase(), "lower");
function createReviewerWallet({ provider, reviewerApi, routePins, actor, storage }) {
  return async (order, kind) => {
    must3(U2.test(order) && Object.hasOwn(method, kind), "\u5BA1\u6838\u8BA2\u5355\u65E0\u6548");
    const k = "SIDUO:MALL:REVIEW:" + actor + ":" + order + ":" + kind;
    const previousHash=storage.getItem(k);if(H2.test(previousHash??"")){await reviewerApi({op:"receipt",order,kind,tx_hash:previousHash});return {hash:previousHash,status:"submitted"};}must3(!previousHash, "原审核状态未确认，请核验原交易");
    const result = await reviewerApi({ op: "prepare", order, kind }), p = result?.plan, r = routePins[p?.asset];
    must3(result.status === "review_prepared" && p.orderId === order && p.chainId === 56 && p.from === actor && p.from === r?.reviewer && p.to === r.registry && p.value === "0" && p.executionAllowed === false && r.verified === true && p.method === method[kind] && keccak256(p.data) === p.dataHash, "\u5BA1\u6838\u51ED\u8BC1\u4E0D\u5339\u914D");
    const decoded = decodeFunctionData({ abi, data: p.data });
    must3(decoded.functionName === method[kind] && decoded.args.every((x) => H2.test(x)), "\u5BA1\u6838\u65B9\u6CD5\u4E0D\u5339\u914D");
    const [chain, accounts, code] = await Promise.all([provider.request({ method: "eth_chainId" }), provider.request({ method: "eth_accounts" }), provider.request({ method: "eth_getCode", params: [r.registry, "latest"] })]);
    must3(chain === "0x38" && lower2(accounts?.[0]) === actor && keccak256(code) === r.registryCodeHash, "\u8BF7\u6838\u5BF9\u7BA1\u7406\u5458\u94B1\u5305\u548C\u5408\u7EA6");
    storage.setItem(k, "pending_without_hash");
    must3(storage.getItem(k) === "pending_without_hash", "\u5BA1\u6838\u72B6\u6001\u65E0\u6CD5\u6301\u4E45\u5316");
    let hash3;
    try {
      hash3 = await provider.request({ method: "eth_sendTransaction", params: [{ from: actor, to: p.to, data: p.data, value: "0x0" }] });
    } catch (e) {
      if (e?.code === 4001) storage.removeItem(k);
      throw e;
    }
    must3(H2.test(hash3 ?? ""), "\u5BA1\u6838\u4EA4\u6613\u72B6\u6001\u4E0D\u660E\uFF0C\u8BF7\u6838\u9A8C\u539F\u4EA4\u6613");
    storage.setItem(k, hash3);
    try {
      await reviewerApi({ op: "receipt", order, kind, tx_hash: hash3 });
    } catch {
    }
    return { hash: hash3, status: "submitted" };
  };
}
__name(createReviewerWallet, "createReviewerWallet");

// pilot-panel.mjs
var endpoint = "https://iboscmmfdiqrmahbeeqg.supabase.co";
var A = /^0x[0-9a-f]{40}$/;
var fmt = /* @__PURE__ */ __name((s) => {
  const v = BigInt(s), f = (v % 10n ** 18n).toString().padStart(18, "0").replace(/0+$/, "");
  return (v / 10n ** 18n).toString() + (f ? "." + f : "");
}, "fmt");
var states = { expired_unpaid: "已过期关闭（未付款）", quoted: "\u7B49\u5F85\u5EFA\u7ACB\u8BA2\u5355", registration_pending: "\u6B63\u5728\u5EFA\u7ACB\u4ED8\u6B3E\u5408\u7EA6", awaiting_payment: "\u5F85\u4ED8\u6B3E", paid: "\u7B49\u5F85\u5546\u5BB6\u4EA4\u4ED8", delivered: "\u7B49\u5F85\u786E\u8BA4\u6536\u8D27", received: "\u7B49\u5F85\u7BA1\u7406\u5BA1\u6838", settled: "\u5DF2\u7ED3\u7B97", cancelled: "\u5DF2\u53D6\u6D88", refund_requested: "\u7B49\u5F85\u552E\u540E\u5904\u7406", refunded: "\u5DF2\u9000\u6B3E" };

function generalApi(getSession,role,publishableKey,fetcher=fetch){
 return async body=>{
  const s=getSession();if(!s||s.role!==role||s.expiresAt<=Date.now()||!A.test(s.address??""))throw Error("请重新登录商城");
  const r=await fetcher(endpoint+"/functions/v1/wallet-mall-v3-"+(role==="admin"?"reviewer":"member"),{method:"POST",headers:{"content-type":"application/json",apikey:publishableKey,"x-siduo-shop-session":s.token},body:JSON.stringify(body),cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000)});
  const j=await r.json();if(!r.ok)throw Error(j.error==="SESSION_REQUIRED"?"请重新登录商城":j.error==="MALL_CLOSED"?"商城付款暂未开放":j.error==="QUOTE_UNAVAILABLE"?"商品、库存、定价或卖家资格暂未通过核验":"当前操作未确认，请核验原订单");
  if(getSession()?.token!==s.token)throw Error("登录已变化，请刷新");return j;
 };
}
function generalControl(doc,label,action,status,busy){
 const b=doc.createElement("button");b.type="button";b.textContent=label;
 b.onclick=async()=>{if(b.disabled||busy.value)return;busy.value=true;b.disabled=true;try{await action()}catch(e){status.textContent=String(e?.message??"操作未确认，请核验原单")}finally{busy.value=false;if(b.isConnected)b.disabled=false}};return b;
}
function generalText(doc,tag,s){const el=doc.createElement(tag);el.textContent=s;return el}
// Keep checkout in the product view. No automatic wallet transaction; only explicit member clicks.
const directPendingStates=["quoted","registration_pending","awaiting_payment"];
function directOrderMatch(o,p){
 return o?.id===p.id&&o.buyer===p.actor&&o.listingId===p.listingId&&o.requestId===p.request&&o.asset===p.asset&&Number(o.units)===p.units&&o.grossRaw===p.grossRaw;
}
function mountDirectCheckout({host,pin,api,provider,getSession,storage,onOpenOrder,resumeOriginal,scheduler=setTimeout,clock=()=>Date.now()}){
 const doc=host.ownerDocument,busy={value:false},initial=getSession(),status=generalText(doc,"p","订单已创建，正在准备安全付款…"),deadlineNote=generalText(doc,"p",""),controls=doc.createElement("div");
 status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 host.replaceChildren(generalText(doc,"h4","订单 "+pin.id.slice(0,8)),generalText(doc,"p","应付 "+fmt(pin.grossRaw)+" "+pin.asset),status,deadlineNote,controls);
 let reading=false,stopped=false,scheduled=false,terminal=false,windowStart=clock(),until=windowStart+600000,payDeadline=null;
 const contextAlive=()=>!stopped&&!terminal&&host.isConnected&&getSession()?.address===pin.actor&&getSession()?.token===initial?.token&&getSession()?.expiresAt>clock();
 const alive=()=>contextAlive()&&doc.visibilityState!=="hidden"&&!host.closest("[hidden]")&&host.getClientRects().length>0;
 const wallet=createWalletCheckout({provider,memberApi:api,routePins:routes,actor:pin.actor,storage});
 const manual=generalControl(doc,"刷新付款状态",async()=>{if(terminal)return;windowStart=clock();until=windowStart+600000;await refresh()},status,{value:false});
 const view=generalControl(doc,"查看我的订单",async()=>{stopped=true;await onOpenOrder?.()},status,{value:false});
 host.append(manual,view);
 function again(delay){
  if(scheduled||!contextAlive())return;
  const now=clock(),stop=Math.min(until,payDeadline??Infinity);
  if(now>=stop){
   if(alive()&&payDeadline!==null&&now>=payDeadline){controls.replaceChildren();status.textContent="付款期限已过，请刷新核验原单；勿付款或重复下单。";}
   else if(alive()&&!busy.value){controls.replaceChildren();status.textContent="自动刷新已暂停，请点刷新付款状态继续核验原单，不要重复下单。";}
   return;
  }
  // While the wallet app/dashboard is hidden, schedule only a local visibility
  // check, never a network request. Resume on the original visible page.
  const interval=delay??(now-windowStart<60000?7000:now-windowStart<180000?12000:20000);
  scheduled=true;scheduler(()=>{scheduled=false;if(!contextAlive())return;if(alive())void refresh();else again()},Math.min(interval,stop-now));
 }
 function action(label,fn){const b=generalControl(doc,label,fn,status,busy);b.className="primary";controls.append(b)}
 async function refresh(){
  if(reading||busy.value||!alive()){again();return}reading=true;
  try{
   const result=await api({op:"orders"});if(!alive()){again();return}
   const item=result.orders?.find(o=>o.id===pin.id);
   if(!directOrderMatch(item,pin)){controls.replaceChildren();status.textContent="原订单暂未核验，请勿重复下单。";again();return}
   if(!directPendingStates.includes(item.state)){terminal=true;manual.hidden=true;controls.replaceChildren();deadlineNote.textContent="";status.textContent=states[item.state]??"订单等待核验";return}
   const deadline=Number(item.payUntil);
   if(Number.isSafeInteger(deadline)&&deadline>0&&deadline<=8640000000000){payDeadline=deadline*1000;deadlineNote.textContent="付款截止："+new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(payDeadline))+"（北京时间）";}
   if(!Number.isSafeInteger(deadline)||deadline<=Math.floor(clock()/1000)){controls.replaceChildren();status.textContent="付款期限已过，系统核验后自动免 Gas 关闭；请勿付款或重复下单。";return}
   if(item.state!=="awaiting_payment"){controls.replaceChildren();status.textContent=item.state==="quoted"?"正在准备原订单凭证，尚未付款。":"订单已创建，正在核验专属付款合约。就绪后本页会显示钱包操作按钮，尚未付款。";
    if(item.state==="quoted"&&resumeOriginal)action("继续准备原订单（不付款）",async()=>{await resumeOriginal(pin);status.textContent="原订单正在核验，请稍候。";again(1500)});
    again();return;
   }
   let x;try{x=await wallet.state(pin.id)}catch{controls.replaceChildren();status.textContent="正在核验付款合约及钱包，请稍候。";again();return}
   if(!alive()){again();return}
   controls.replaceChildren();
   if(clock()>=payDeadline){status.textContent="付款期限已过，请刷新核验原单；勿付款或重复下单。";return}
   if(x.records?.pay){status.textContent="原付款已提交或等待核验，请勿重复付款。";again();return}
   if(x.status!==0||!x.paymentAllowed){status.textContent="正在核验当前付款状态，请勿手动转账。";again();return}
   const due=BigInt(pin.grossRaw);
   if(BigInt(x.balanceRaw)<due){status.textContent="钱包余额不足，请补足 "+pin.asset+" 后刷新付款状态。";return}
   const allowance=BigInt(x.allowanceRaw);
   if(allowance===due){status.textContent="付款已就绪，请在钱包核对并确认。";
    action("立即付款 · "+fmt(pin.grossRaw)+" "+pin.asset,async()=>{await wallet.act(pin.id,"pay");controls.replaceChildren();status.textContent="付款已提交，正在核验到账，请勿重复付款。";again(1500)});return}
   if(allowance===0n&&!x.records?.approve){status.textContent="首次付款需在钱包授权本订单的准确金额，然后确认付款。";
    action("授权本单金额 · "+fmt(pin.grossRaw)+" "+pin.asset,async()=>{await wallet.act(pin.id,"approve");controls.replaceChildren();status.textContent="授权已提交，确认后会显示付款按钮。";again(1500)});return}
   if(allowance===0n&&x.records?.approve){status.textContent="原授权已提交，正在核验，请勿重复授权。";again();return}
   status.textContent="原钱包授权需核验，请通过原订单处理；不会自动扣款。";
  }catch{if(alive()){controls.replaceChildren();status.textContent="原订单付款状态暂未核验，请刷新状态，勿重复下单。";}again()}
  finally{reading=false}
 }
 void refresh();
 return ()=>{stopped=true};
}
async function generalPreOrderBalance(provider,actor,asset,gross,routePins=routes){
 if(!provider?.request||!/^0x[a-f0-9]{40}$/.test(actor??"")||!/^[1-9]\d*$/.test(gross??""))throw Error("请连接会员绑定的钱包并刷新报价");
 const route=routePins[asset];if(!route?.verified||route.chain!==56)throw Error("付款币种暂未核验");
 const context=async()=>{const [chain,accounts]=await Promise.all([provider.request({method:"eth_chainId"}),provider.request({method:"eth_accounts"})]);return chain==="0x38"&&Array.isArray(accounts)&&String(accounts[0]??"").toLowerCase()===actor};
 if(!await context())throw Error("请切换到会员绑定的 BNB Chain 钱包");
 let code,raw;try{[code,raw]=await Promise.all([provider.request({method:"eth_getCode",params:[route.token,"latest"]}),provider.request({method:"eth_call",params:[{to:route.token,data:encodeFunctionData({abi:E,functionName:"balanceOf",args:[actor]})},"latest"]})]);}catch{throw Error("暂时无法核对钱包余额，请稍后重试")}
 if(typeof code!=="string"||!/^0x(?:[0-9a-fA-F]{2})+$/.test(code)||keccak256(code)!==route.tokenCodeHash||typeof raw!=="string"||!/^0x[0-9a-fA-F]{64}$/.test(raw))throw Error("付款币种或钱包余额暂未核验");
 if(!await context())throw Error("钱包或网络已切换，请重新核对");
 const balance=BigInt(raw);return {enough:balance>=BigInt(gross),balanceRaw:balance.toString()};
}
async function mountGeneralOffer({host,getSession,item,provider,publishableKey,onCreated,fetcher=fetch,storage=localStorage}) {
 const doc=host.ownerDocument,api=generalApi(getSession,"member",publishableKey,fetcher),status=generalText(doc,"p","正在核对付款状态…"),busy={value:false};host.replaceChildren(status);
 const g=await api({op:"status"});if(g.intakeAllowed!==true){status.textContent="正式商城支付尚未开放。";return}
 const supported=["SO","USDT","USDC"].filter(a=>(item.currency_policy?.allowed??["SO","USDT","USDC"]).includes(a)&&/^[1-9]\d*$/.test(item[{SO:"price_so",USDT:"price_usdt",USDC:"price_usdc"}[a]]??""));
 const pilot=item.phonePilot??null;
 if(pilot&&(supported.length!==1||!validatePilotPin(pilot,supported[0],1))) {status.textContent="单笔验收条件尚未核验。";return;}
 if(!supported.length){status.textContent="卖家尚未设置可用售价。";return}status.textContent="";
 const selector=doc.createElement("select"),qty=doc.createElement("input"),estimate=generalText(doc,"p","");qty.type="number";qty.min="1";qty.max="100";qty.value="1";qty.inputMode="numeric";
 for(const a of supported){const o=doc.createElement("option");o.value=a;o.textContent=a;selector.append(o)}
 host.append(generalText(doc,"label","选择付款币种"),selector,generalText(doc,"label","购买数量"),qty,estimate);
 let ticket=0;
 const update=()=>{ticket++;const a=selector.value,n=Number(qty.value),raw=item[{SO:"price_so",USDT:"price_usdt",USDC:"price_usdc"}[a]];estimate.textContent=supported.includes(a)&&Number.isSafeInteger(n)&&n>=1&&n<=100&&/^[1-9]\d*$/.test(raw??"")?"预计应付 "+fmt((BigInt(raw)*BigInt(n)).toString())+" "+a:"请输入有效购买数量";status.textContent=""};
 selector.onchange=qty.oninput=update;update();if(pilot){qty.readOnly=true;qty.max="1";selector.disabled=true;}
 const phoneOnly=item.skuKind==="recharge";
 let phoneOffer=null;
 if(phoneOnly){if(!pilot)return;phoneOffer=await mountPhoneOffer({host,item,qty,api:makePhoneRecipientApi({getSession,provider,publishableKey,fetcher,privatePilotCheckout:true}),alive:()=>host.isConnected&&!!getSession()});if(!phoneOffer)return;}
 const mixedApi=createMixedBrowserApi({getSession,role:"member",publishableKey,fetcher});
 let mixedOption=null,mixedStatus=null;
 if(!pilot&&MIXED_UI_READY&&supported.includes("SO"))void (async()=>{try{mixedStatus=await mixedApi({op:"status"});if(mixedStatus?.status==="available"&&mixedStatus.general===true&&mixedStatus.intakeAvailable===true&&host.isConnected)mixedOption=await attachMixedCreditOption({host,assetSelector:selector,qtyInput:qty,item,getSession,api:mixedApi,provider,storage,statusOverride:mixedStatus,beforeReserve:phoneOffer?async p=>phoneOffer.prepare({request:p.request,units:p.units,asset:"SO"}):undefined,checkBalance:raw=>generalPreOrderBalance(provider,getSession().address,"SO",raw)})}catch{}})();
 const mixedCheckout=order=>mountMixedDirectCheckout({host,created:order,api:mixedApi,provider,getSession,storage,onOpenOrder:onCreated});
 const resume=async pin=>{const p=await api({op:"preview",listing:pin.listingId,request:pin.request,asset:pin.asset,units:pin.units}),q=p.quote;if(!q||q.gross_raw!==pin.grossRaw)throw Error("原订单报价不一致，请核验");const r=await api({op:"reserve",listing:pin.listingId,request:pin.request,asset:pin.asset,units:pin.units,listing_revision:q.listing_revision,currency_revision:q.currency_revision,unit_raw:q.unit_raw,fee_bps:q.fee_bps});if(r.order?.id!==pin.id)throw Error("原订单状态待核验")};
 const checkout=pin=>mountDirectCheckout({host,pin,api,provider,getSession,storage,onOpenOrder:onCreated,resumeOriginal:resume});
 host.append(generalControl(doc,"下单并付款",async()=>{
  const a=selector.value,n=Number(qty.value),s=getSession(),version=++ticket;
  if(!supported.includes(a)||!Number.isSafeInteger(n)||n<1||n>100||!s||!provider?.request||pilot&&!validatePilotPin(pilot,a,n))throw Error("请连接钱包并输入1至100的整数件数");
  const existing=await api({op:"orders"});if(version!==ticket||selector.value!==a||Number(qty.value)!==n)return;
  if(!Array.isArray(existing.orders))throw Error("暂无法核对原订单，请勿重复下单");
  const matches=existing.orders.filter(o=>o.buyer===s.address&&o.listingId===item.id&&o.asset===a&&Number(o.units)===n&&directPendingStates.includes(o.state));
  if(pilot&&(matches.some(o=>o.id!==pilot.orderId||o.requestId!==pilot.request)||existing.orders.some(o=>o.requestId===pilot.request&&o.id!==pilot.orderId))){status.textContent="单笔验收出现不一致，请前往原订单核验，不要重复操作。";return;}
  if(matches.length>1){status.textContent="已有多笔待核验的同类订单，请前往我的订单选择原单。";host.append(generalControl(doc,"查看我的订单",()=>onCreated?.(),status,busy));return}
  if(matches.length===1){const o=matches[0];if(!U2.test(o.id??"")||!U2.test(o.requestId??"")||!/^[1-9]\d*$/.test(o.grossRaw??""))throw Error("原订单状态待核验");checkout({id:o.id,actor:s.address,listingId:item.id,request:o.requestId,asset:a,units:n,grossRaw:o.grossRaw});return}
  if(!pilot&&MIXED_UI_READY&&a==="SO"&&((mixedStatus?.general===true&&!!mixedOption)||storage.getItem("siduo:mixed-request:v4:"+s.address+":"+item.id))){
   let originalMixed=null;try{const response=await mixedApi({op:"orders"});if(Array.isArray(response.orders))originalMixed=response.orders;}catch{}
   if((mixedOption||storage.getItem("siduo:mixed-request:v4:"+s.address+":"+item.id))&&!Array.isArray(originalMixed))throw Error("暂无法核对原奖励订单，请勿重复下单");
   if(originalMixed){
    for(const o of originalMixed)mixedOption?.controller.clearVerifiedTerminal(o);
    const pending=originalMixed.filter(o=>o.role==="buyer"&&o.listingId===item.id&&Number(o.units)===n&&["reserved","awaiting_payment"].includes(o.state));
    if(pending.length>1){status.textContent="已有多笔原抵扣订单，请前往我的订单核验。";return}
    if(pending.length===1){mixedCheckout(pending[0]);return}
   }
   if(mixedOption?.selected()){
    const original=mixedOption.controller.resume();
    if(original?.submitted&&original.orderId){const found=originalMixed?.find(o=>o.orderId===original.orderId);if(found&&["reserved","awaiting_payment"].includes(found.state)){mixedCheckout(found);return;}}
    const created=await mixedOption.checkout();if(created){phoneOffer?.clear();mixedCheckout(created);}return;
   }
  }
  const k="SIDUO:MALL:REQUEST:"+s.address+":"+item.id+":"+a+":"+n;let request=pilot?pilot.request:storage.getItem(k);
  if(pilot&&existing.orders.some(o=>o.buyer===s.address&&o.requestId===pilot.request&&!directPendingStates.includes(o.state))){status.textContent="该专项原订单已结束，请勿重复下单。";return;}
  if(U2.test(request??"")&&existing.orders.some(o=>o.buyer===s.address&&o.requestId===request&&!directPendingStates.includes(o.state)))storage.removeItem(k),request=null;
  if(!U2.test(request??"")){if(pilot)throw Error("单笔验收指令不一致");request=crypto.randomUUID();storage.setItem(k,request);if(storage.getItem(k)!==request)throw Error("无法保留原订单请求")}
  const preview=await api({op:"preview",listing:item.id,request,asset:a,units:n}),q=preview.quote;
  if(version!==ticket||selector.value!==a||Number(qty.value)!==n)return;
  if(!q||q.asset!==a||q.units!==n||!/^[1-9]\d*$/.test(q.gross_raw??"")||BigInt(q.gross_raw)>1000000000000000000000n||pilot&&!validPilotQuote(pilot,q,a,n))throw Error("报价不符合单笔金额上限");
  if(phoneOffer)phoneOffer.validate();
  status.textContent="正在核对付款钱包余额…";
  const balance=await generalPreOrderBalance(provider,s.address,a,q.gross_raw);
  if(version!==ticket||selector.value!==a||Number(qty.value)!==n||getSession()?.token!==s.token||getSession()?.address!==s.address)return;
  if(!balance.enough){status.textContent="余额不足：当前 "+fmt(balance.balanceRaw)+" "+a+"，需 "+fmt(q.gross_raw)+" "+a+"。未创建订单，无需取消。";return}
  status.textContent="";
  if(!window.confirm("确认下单，应付 "+fmt(q.gross_raw)+" "+a+"。钱包付款须由您本人随后确认，链上网络 Gas 由钱包另行显示。"))return;
  selector.disabled=qty.disabled=true;status.textContent="正在创建订单，请勿重复操作…";
  try{
   if(phoneOffer)await phoneOffer.prepare({request,units:n,asset:a});
   if(getSession()?.token!==s.token||getSession()?.address!==s.address||selector.value!==a||Number(qty.value)!==n)throw Error("钱包或选项已变化，请重新核对原单");
   const r=await api({op:"reserve",listing:item.id,request,asset:a,units:n,listing_revision:q.listing_revision,currency_revision:q.currency_revision,unit_raw:q.unit_raw,fee_bps:q.fee_bps});
   if(!U2.test(r.order?.id??"")||r.order.asset!==a||Number(r.order.units)!==n||pilot&&(r.order.id!==pilot.orderId||r.order.requestId&&r.order.requestId!==pilot.request))throw Error("订单状态待核验");
   phoneOffer?.clear();storage.removeItem(k);checkout({id:r.order.id,actor:s.address,listingId:item.id,request,asset:a,units:n,grossRaw:q.gross_raw});
  }catch(e){status.textContent="原订单创建结果待核验，请点下单并付款继续原订单，勿手动转账。";throw e}
  finally{selector.disabled=!!pilot;qty.disabled=false;}
 },status,busy));
}
// The server freezes a 20-minute payment deadline and seven-day delivery deadline
// from the same quote-generation second. Older/unknown schemas must not invent timestamps.
function generalOrderTime(o){
 if(o?.mode==="mixed_v4"){const t=Date.parse(o.createdAt);return Number.isFinite(t)?Math.floor(t/1000):null}
 const p=Number(o?.payUntil),d=Number(o?.deliverUntil);
 return Number.isSafeInteger(p)&&Number.isSafeInteger(d)&&p>1200&&d-p===7*86400-1200&&p<=8640000000000?p-1200:null;
}
function generalOrderNewest(list){
 return [...list].sort((a,b)=>(generalOrderTime(b)??-1)-(generalOrderTime(a)??-1)||String(a?.id??"").localeCompare(String(b?.id??"")));
}
function generalOrderTimeText(o){
 const t=generalOrderTime(o);
 if(t===null)return "下单时间未记录";
 const formatted=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(t*1000));
 return "下单时间（报价生成） "+formatted+"（北京时间）";
}
function generalFrozenFeeText(o){
 if(!/^[1-9]\d*$/.test(o.grossRaw??"")||!/^\d+$/.test(o.feeRaw??""))return null;
 const gross=BigInt(o.grossRaw),fee=BigInt(o.feeRaw);if(fee>=gross)return null;
 const rawBps=fee*10000n,rate=rawBps%gross===0n&&rawBps/gross<10000n?String(Number(rawBps/gross)/100)+"%":null;
 const isSettled=o.state==="settled",isClosed=["cancelled","refunded","expired_unpaid"].includes(o.state);
 if(isClosed)return "原报价平台费 "+(rate?rate+" · ":"")+fmt(o.feeRaw)+" "+o.asset+"（订单已"+(o.state==="refunded"?"退款":o.state==="expired_unpaid"?"过期关闭":"取消")+"，不代表实际扣费）";
 return "本单平台手续费 "+(rate?rate+" · ":"")+fmt(o.feeRaw)+" "+o.asset+" · 商家"+(isSettled?"实收":"预计实收")+" "+fmt(String(gross-fee))+" "+o.asset;
}
function mountGeneralOrders({host,getSession,provider,publishableKey,fetcher=fetch,storage=localStorage,sellerOnly=false,overviewOnly=false}){
 const doc=host.ownerDocument,busy={value:false},initial=getSession();let closed=false,refreshing=false,refreshAgain=false;
 let journeySelection={role:"all",stage:"all"};

 const current=()=>!closed&&getSession()?.token===initial?.token&&getSession()?.address===initial?.address?getSession():null;
 const api=generalApi(current,initial?.role,publishableKey,fetcher),mixedApi=createMixedBrowserApi({getSession:current,role:initial?.role,publishableKey,fetcher});
 const recipientApi=makePhoneRecipientApi({getSession:current,provider,publishableKey,fetcher,privatePilotOrders:true});
 const afterApi=makeAfterSaleApi({getSession:current,publishableKey,fetcher,checkWallet:async()=>{const s=current();if(!s||!provider?.request)throw Error("SESSION_REQUIRED");const [chain,accounts]=await Promise.all([provider.request({method:"eth_chainId"}),provider.request({method:"eth_accounts"})]);if(chain!=="0x38"||String(accounts?.[0]??"").toLowerCase()!==s.address||!current())throw Error("SESSION_REQUIRED");}});
 async function refresh(){if(!current())return;if(refreshing){refreshAgain=true;return;}refreshing=true;const s=current(),status=generalText(doc,"p","正在核对订单…");host.replaceChildren(status);
 const journeyFlags=s?.role==="member"&&!sellerOnly?loadOrderFeatureFlags(fetcher,undefined,publishableKey):Promise.resolve({statusFilter:false,roleFilter:false});
 try{
  if(!s)return;
  const recipientSummaryPromise=recipientApi({op:"summary"}).catch(()=>[]);
  const admin=s.role==="admin",g=admin?await api({op:"list"}):await api({op:"status"}),normalList=admin?g.orders:(await api({op:"orders"})).orders,active=["intake","settlement"].includes(g.phase);
  const recipientIds=new Set();
  let mixedList=[],mixedComplete=!MIXED_UI_READY;if(MIXED_UI_READY)try{const r=await mixedApi({op:admin?"list":"orders"});if(Array.isArray(r.orders)){mixedList=r.orders.map(o=>({...o,id:o.orderId}));mixedComplete=true}}catch{}
   const recipientSummary=await recipientSummaryPromise;if(Array.isArray(recipientSummary))for(const row of recipientSummary)if(row.kind==="recharge"&&U2.test(row.orderId))recipientIds.add(row.orderId);
   let list=Array.isArray(normalList)?[...normalList,...mixedList]:normalList;
   let merchant=null;const visibleCards=[];
   if(sellerOnly){if(admin||!current()||!Array.isArray(list))throw Error("销售订单暂不可用");merchant=await import("./merchant-center-20261230.mjs?v=merchant-center-20261230");if(!current())return;list=merchant.merchantOrders(list,s.address);}
  const mixedWallet=!MIXED_UI_READY||admin?null:createMixedWalletClient({provider,getSession:current,memberApi:mixedApi,storage});
  const mixedAdmin=MIXED_UI_READY&&admin?createMixedAdminWalletClient({provider,getSession:current,reviewerApi:mixedApi,storage}):null;
  if(!current()||!Array.isArray(list))return;
  status.textContent=active?"":"正式商城暂未开放收款，历史订单可查询。";const wallet=admin?null:createWalletCheckout({provider,memberApi:api,routePins:routes,actor:s.address,storage});const review=admin?createReviewerWallet({provider,reviewerApi:api,routePins:routes,actor:s.address,storage}):null;
  if(!sellerOnly&&MIXED_UI_READY&&!admin){try{const pilotStatus=await mixedApi({op:"status"});if(current()&&host.isConnected)renderPilotOrder({host,status:pilotStatus,getSession:current,api:mixedApi,provider,storage,checkBalance:raw=>generalPreOrderBalance(provider,current().address,"SO",raw),onOpenOrder:refresh})}catch{}}
  if(sellerOnly){merchant.mountMerchantSummary({host,rows:list,complete:mixedComplete,overview:overviewOnly,filterCards:(filter,query)=>{let count=0;for(const {o,c} of visibleCards){c.hidden=!merchant.merchantMatches(o,filter,query);if(!c.hidden)count++;}return count;}});if(overviewOnly)return;}
   if(!list.length)host.append(generalText(doc,"p",sellerOnly?(mixedComplete?"暂无销售订单。":"暂无已读取的销售订单；部分来源待同步。"):"暂无正式订单。"));
  const add=(card,label,fn)=>card.append(generalControl(doc,label,async()=>{if(!current()||!card.isConnected)return;await fn();await refresh()},status,busy));
  if(admin)mountAfterSaleQueue({host,api:afterApi,alive:()=>!!current()&&host.isConnected});
  const attachAfter=(card,o)=>{const role=admin?"admin":o.mode==="mixed_v4"?o.role:o.buyer===s.address?"buyer":o.seller===s.address?"seller":null;if(role){mountAfterSale({host:card,order:o,viewerRole:role,api:afterApi,alive:()=>!!current()&&card.isConnected});if(recipientIds.has(o.orderId??o.id))attachPhoneOrder({host:card,orderId:o.orderId??o.id,viewerRole:role,api:recipientApi,alive:()=>!!current()&&card.isConnected,onRefresh:refresh});}};
  const rows=[],journeyPairs=[];
  for(const o of generalOrderNewest(list)){if(o.mode==="mixed_v4"){try{const card=renderMixedOrderCard({doc,order:o,memberWallet:mixedWallet,adminWallet:mixedAdmin,api:mixedApi,rechargeOrder:recipientIds.has(o.orderId??o.id),onRefresh:refresh});host.append(card);attachAfter(card,o);if(!admin&&!sellerOnly)journeyPairs.push({o,c:card});if(sellerOnly){card.classList.add("merchant-sales-card");visibleCards.push({o,c:card});}}catch{}continue}if(!U2.test(o.id??"")||!routes[o.asset]||!/^[0-9]+$/.test(o.grossRaw??""))continue;const c=doc.createElement("section");c.className="card";const deadline=Number(o.payUntil),expired=["quoted","registration_pending","awaiting_payment"].includes(o.state)&&Number.isSafeInteger(deadline)&&deadline>0&&deadline<=Math.floor(Date.now()/1000);c.append(generalText(doc,"h4",o.asset+" · "+o.id.slice(0,8)),generalText(doc,"p",generalOrderTimeText(o)),generalText(doc,"p",expired?"付款期限已过 · 系统核验免 Gas 关闭":o.state==="registration_pending"?"订单已创建 · 正在核验付款合约":states[o.state]??"待核验"),generalText(doc,"p","订单金额 "+fmt(o.grossRaw)+" "+o.asset));if(recipientIds.has(o.id)&&Number.isSafeInteger(deadline)&&deadline>0&&directPendingStates.includes(o.state))c.append(generalText(doc,"p","付款截止："+new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(deadline*1000))+"（北京时间）"));if(expired)c.append(generalText(doc,"p","请勿手动付款或重复下单；确认未付款后自动关闭，不需钱包签名。"));else if(o.state==="registration_pending")c.append(generalText(doc,"p","尚未付款，系统核验后才会显示钱包付款入口。"));
   if(admin||o.seller===s.address){const feeLine=generalFrozenFeeText(o);if(feeLine)c.append(generalText(doc,"p",feeLine));}
   host.append(c);attachAfter(c,o);if(!admin&&!sellerOnly)journeyPairs.push({o,c});rows.push({o,c,expired});if(sellerOnly){c.classList.add("merchant-sales-card");visibleCards.push({o,c});}
  }
  if(!admin&&!sellerOnly){
   // Paint original cards immediately. Optional gates fail closed; never block checkout hydration.
   void journeyFlags.then(flags=>{if(!current()||!status.isConnected)return;mountOrderJourney({host,pairs:journeyPairs,actor:s.address,complete:mixedComplete,statusFilter:flags.statusFilter,roleFilter:flags.roleFilter,alive:()=>!!current()&&status.isConnected,busy:()=>busy.value,selection:journeySelection,onSelect:x=>{journeySelection=x}});});
  }
  // Paint transaction history first; hydrate only the original permitted action controls.
  for(const {o,c,expired} of rows){if(!current()||!c.isConnected)return;
   if(o.digitalProofRequired===true)renderDigitalProofStatus({doc,host:c,order:o});
   if(active&&admin){const kind=o.state==="received"?"delivery_review":o.state==="refund_requested"?"refund_review":o.state==="awaiting_payment"&&Number(o.payUntil)<=Math.floor(Date.now()/1000)?"cancel_unpaid":null;if(kind){const saved=storage.getItem("SIDUO:MALL:REVIEW:"+s.address+":"+o.id+":"+kind);if(H2.test(saved??""))add(c,"核验已提交的原审核（不重复签名）",()=>review(o.id,kind));else if(saved)c.append(generalText(doc,"p","原审核状态不明，请联系管理员核验原交易"));else if(kind==="cancel_unpaid")c.append(generalText(doc,"p","系统将核验链上未付款状态，无需管理员支付 Gas。"));else try{const plan=await api({op:"prepare",order:o.id,kind});if(plan?.status==="review_prepared"){const label=kind==="refund_review"?"核准原币原额退款":kind==="cancel_unpaid"?"关闭已过期未付款订单":"确认本次审核";add(c,label,async()=>{if(window.confirm(kind==="refund_review"?"确认本单售后退款？审核后仅向原付款会员退回本单原币原额。":kind==="cancel_unpaid"?"确认关闭已过期且链上未付款的订单？":"确认实际交付审核？"))await review(o.id,kind)})}else if(kind==="refund_review")c.append(generalText(doc,"p","正在核验原付款和会员退款申请"))}catch{}}}
   if(active&&!admin&&o.buyer===s.address&&o.state==="quoted"&&g.intakeAllowed===true&&Number(o.payUntil)>Math.floor(Date.now()/1000)&&U2.test(o.listingId??"")&&U2.test(o.requestId??"")){
     add(c,"恢复原订单凭证（不付款）",async()=>{const p=await api({op:"preview",listing:o.listingId,request:o.requestId,asset:o.asset,units:o.units});const q=p.quote;await api({op:"reserve",listing:o.listingId,request:o.requestId,asset:o.asset,units:o.units,listing_revision:q.listing_revision,currency_revision:q.currency_revision,unit_raw:q.unit_raw,fee_bps:q.fee_bps})});
   }
   if(active&&!admin&&!expired&&o.buyer===s.address&&o.state==="awaiting_payment"){
    const isPhoneOrder=recipientIds.has(o.id);
    if(isPhoneOrder&&U2.test(o.listingId??"")&&U2.test(o.requestId??"")&&/^[1-9]\d*$/.test(o.grossRaw??"")){
      c.append(generalText(doc,"p","话费订单尚未付款，请从本单继续。不要重新下单。"));
      const resume=generalControl(doc,"继续本单付款 · "+fmt(o.grossRaw)+" "+o.asset,async()=>{
        if(!current()||!c.isConnected)return;
        mountDirectCheckout({host:c,pin:{id:o.id,actor:s.address,listingId:o.listingId,request:o.requestId,asset:o.asset,units:Number(o.units),grossRaw:o.grossRaw},api,provider,getSession:current,storage,onOpenOrder:refresh});
      },status,busy);
      resume.className="primary";c.append(resume);
    }
    let x;try{x=await wallet.state(o.id)}catch{}
    if(x?.records?.pay)c.append(generalText(doc,"p","原付款已提交，正在核验，请勿重复付款"));
    else if(g.intakeAllowed===true&&x?.paymentAllowed&&BigInt(x.balanceRaw)>=BigInt(o.grossRaw)){
      const allow=BigInt(x.allowanceRaw),due=BigInt(o.grossRaw);
      if(allow===due)add(c,"在钱包确认付款",()=>wallet.act(o.id,"pay"));
      else if(allow===0n&&!x.records.approve)add(c,"仅授权本单金额",()=>wallet.act(o.id,"approve"));
      else c.append(generalText(doc,"p","请核对原授权，暂不能付款。"));
    }else c.append(generalText(doc,"p","余额不足或付款通道暂未核验。"));
    if(x?.status===0&&!x.records?.pay){
      if(isPhoneOrder){const more=doc.createElement("details");more.append(generalText(doc,"summary","其他操作：取消订单"),generalText(doc,"p","取消会结束这笔订单，无法再付款，链上操作可能产生 Gas 费用。未付款超时可自动关闭。"));add(more,"确认取消未付款订单",async()=>{if(window.confirm("确认取消这笔未付款订单？取消不可恢复，并可能产生链上 Gas。"))await wallet.act(o.id,"cancel")});c.append(more)}
      else add(c,"取消未付款订单",async()=>{if(window.confirm("确认取消未付款订单？"))await wallet.act(o.id,"cancel")});
    }
   }
   if(active&&!admin&&o.seller===s.address&&o.state==="paid"){
     if(recipientIds.has(o.id))c.append(generalText(doc,"p","话费充值请使用本单专用交付入口。"));
     else if(o.fulfillment==="digital"&&o.digitalProofRequired===true){const input=renderDigitalProofInput({doc,host:c});add(c,"提交交付凭证",async()=>{const ref=digitalProofReference(input.value);if(window.confirm("确认已实际完成本单数字服务，并核对真实凭证号？")){await api({op:"deliver",order:o.id,tracking:ref});input.value="";}});}
     else if(o.fulfillment==="digital")add(c,"登记实际服务交付",async()=>{if(window.confirm("确认线上服务已经实际交付？"))await api({op:"deliver",order:o.id,tracking:null})});
     else{const input=doc.createElement("input");input.placeholder="物流单号";c.append(input);add(c,"登记发货",async()=>{if(!input.value.trim())throw Error("请填写真实物流单号");if(window.confirm("确认已实际发货？"))await api({op:"deliver",order:o.id,tracking:input.value.trim()})})}
   }
   if(active&&!admin&&o.buyer===s.address&&["paid","delivered"].includes(o.state)){let x;try{x=await wallet.state(o.id)}catch{}if(x?.records?.refund||x?.refundRequested)c.append(generalText(doc,"p","退款申请已提交，正在核验，勿重复操作"));else if(x?.status===1&&!x.buyerAccepted&&!x.records?.accept)add(c,"申请原单退款",async()=>{if(window.confirm("确认申请本单退款？不会立即转账，待平台核验和审核后按原币原额退回。"))await wallet.act(o.id,"refund")});if(o.state==="delivered"&&x?.status===1&&!x.refundRequested&&!x.buyerAccepted&&!x.records?.refund&&!x.records?.accept)add(c,"确认实际收到商品或服务",async()=>{if(window.confirm("确认实际收到商品或服务？"))await wallet.act(o.id,"accept")});}
   
   if(active&&!admin&&o.buyer===s.address&&["awaiting_payment","delivered","paid","refund_requested"].includes(o.state)){const more=doc.createElement("details"),sum=generalText(doc,"summary","原交易异常处理"),input=doc.createElement("input"),select=doc.createElement("select");input.placeholder="0x… 原交易哈希";for(const [act,label] of [["pay","原付款"],["accept","原收货"],["cancel","原取消"],["refund","原退款申请"]]){const opt=doc.createElement("option");opt.value=act;opt.textContent=label;select.append(opt)}more.append(sum,select,input);add(more,"核验原交易",()=>wallet.recover(o.id,select.value,input.value.trim().toLowerCase()));c.append(more);}
  }
 }catch(e){status.textContent=String(e?.message??"读取订单失败，请刷新")}finally{refreshing=false;if(refreshAgain&&current()){refreshAgain=false;void refresh()}}
 }
 void refresh();return()=>{closed=true;host.replaceChildren()};
}
export { mountGeneralOffer,mountGeneralOrders };
