"""Export the portfolio's Dense-only Keras HDF5 model for static browser inference.

Requires h5py and numpy. No TensorFlow, retraining, or Python server is needed.
Usage: python scripts/export-digit-model.py model.h5 output_dir --mnist mnist.npz
"""

import argparse
import hashlib
import json
from pathlib import Path

import h5py
import numpy as np


def forward(inputs, layers):
    values = inputs
    for kernel, bias, activation in layers:
        values = values @ kernel + bias
        if activation == "relu":
            values = np.maximum(values, 0)
        elif activation == "softmax":
            values = np.exp(values - values.max(axis=-1, keepdims=True))
            values /= values.sum(axis=-1, keepdims=True)
    return values


def export(source, destination, mnist, reference=None):
    destination.mkdir(parents=True, exist_ok=True)
    manifest = {
        "format": "dense-float32-v1",
        "sourceSha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "inputShape": [28, 28],
        "labels": list("0123456789"),
        "weights": "weights.bin",
        "layers": [],
    }
    parameters = []
    original_layers = []
    offset = 0
    with h5py.File(source, "r") as model:
        config = json.loads(model.attrs["model_config"])
        if config["class_name"] != "Sequential":
            raise ValueError("Only the inspected Sequential model is supported")
        previous_units = 784
        for layer in config["config"]["layers"]:
            if layer["class_name"] == "InputLayer":
                shape = layer["config"].get("batch_shape", layer["config"].get("batch_input_shape"))
                if shape != [None, 784]:
                    raise ValueError("Expected a 784-value MNIST input")
                continue
            if layer["class_name"] != "Dense":
                raise ValueError("Unsupported layer; do not silently change the model")
            settings = layer["config"]
            if settings["activation"] not in ("relu", "softmax", "linear") or not settings["use_bias"]:
                raise ValueError("Unsupported Dense configuration")
            datasets = {}
            model["model_weights"][settings["name"]].visititems(
                lambda name, value: datasets.update({name.split("/")[-1].split(":")[0]: value[()]})
                if isinstance(value, h5py.Dataset) else None
            )
            kernel = np.asarray(datasets["kernel"], dtype="<f4")
            bias = np.asarray(datasets["bias"], dtype="<f4")
            if kernel.shape != (previous_units, settings["units"]) or bias.shape != (settings["units"],):
                raise ValueError("Weight shapes do not match the model architecture")
            if not np.isfinite(kernel).all() or not np.isfinite(bias).all():
                raise ValueError("Non-finite model weights")
            manifest["layers"].append({
                "name": settings["name"], "inputs": previous_units,
                "units": settings["units"], "activation": settings["activation"],
                "kernelOffset": offset, "biasOffset": offset + kernel.size,
            })
            parameters.extend((kernel.ravel(), bias))
            original_layers.append((kernel, bias, settings["activation"]))
            offset += kernel.size + bias.size
            previous_units = settings["units"]
    if previous_units != 10 or manifest["layers"][-1]["activation"] != "softmax":
        raise ValueError("Expected ten softmax digit probabilities")
    weights = np.concatenate(parameters).astype("<f4")
    manifest["parameterCount"] = int(weights.size)
    (destination / "weights.bin").write_bytes(weights.tobytes())
    restored = np.frombuffer((destination / "weights.bin").read_bytes(), dtype="<f4")
    if not np.array_equal(weights, restored):
        raise ValueError("Exported weights differ from the supplied model")
    if mnist:
        with np.load(mnist, allow_pickle=False) as data:
            test_images = data["x_test"]
            targets = data["y_test"]
        inputs = test_images.reshape(-1, 784).astype(np.float32) / 255
        probabilities = np.concatenate([
            forward(inputs[start:start + 256], original_layers)
            for start in range(0, len(inputs), 256)
        ])
        correct = int((probabilities.argmax(axis=1) == targets).sum())
        manifest["evaluation"] = {"dataset": "MNIST test", "examples": len(targets), "correct": correct, "accuracy": correct / len(targets)}
        samples = []
        for digit in range(10):
            index = int(np.flatnonzero(targets == digit)[0])
            samples.append({"label": digit, "index": index, "pixels": test_images[index].ravel().tolist()})
        (destination / "samples.json").write_text(json.dumps(samples, separators=(",", ":")), encoding="utf-8")
        manifest["samples"] = "samples.json"
        # Deterministic inputs and NumPy reference outputs for verifying the JavaScript forward pass.
        references = [{"input": inputs[s["index"]].tolist(), "expected": probabilities[s["index"]].tolist()} for s in samples]
        if reference:
            reference.write_text(json.dumps(references), encoding="utf-8")
    (destination / "model.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"parameters": manifest["parameterCount"], "bytes": len(weights.tobytes()), "evaluation": manifest.get("evaluation")}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--mnist", type=Path)
    parser.add_argument("--reference", type=Path)
    args = parser.parse_args()
    export(args.source, args.destination, args.mnist, args.reference)
