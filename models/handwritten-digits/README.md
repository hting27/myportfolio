# Handwritten digit model

These static assets contain the user's supplied `mnist_model.h5` weights. The source
SHA-256 and exact architecture are recorded in `model.json`. No retraining or weight
quantization was performed. `weights.bin` stores little-endian float32 kernels and
biases in the offsets declared by the manifest.

The model has four ReLU hidden layers (11, 40, 73, 14 units) and a ten-class softmax
output. `js/main.js` evaluates these Dense layers directly in JavaScript. No Python
server, external prediction API, or temporary Gradio share URL is used.

The supplied model was evaluated on all 10,000 original MNIST test examples: 9,593
correct, or 95.93%. The notebook's older recorded result is 95.61%; the two results
are documented separately and are not presented as a conversion improvement.

`samples.json` contains the first test example for each class in the MNIST dataset
distributed by Keras: https://storage.googleapis.com/tensorflow/tf-keras-datasets/mnist.npz
The samples are not selected according to whether the model classifies them correctly.

To reproduce the export, install `h5py` and `numpy`, then run:

```text
python scripts/export-digit-model.py mnist_model.h5 models/handwritten-digits --mnist mnist.npz
```

Use `--reference path.json` to export independent NumPy outputs for numerical
comparison with the JavaScript forward pass. The source notebook's training
preprocessing and the browser's ink-cropping/centering adaptation are described on
the project page. Test-set accuracy does not guarantee accuracy on arbitrary drawings.
